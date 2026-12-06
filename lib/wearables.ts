// Apple Health export import. Pure parser plus a localStorage store that follows
// the lib/profiles.ts StorageLike pattern: every read is parse-safe and never
// throws (private-mode browsers, corrupt data). Nothing here leaves the browser.
import type { StorageLike } from "./profiles.ts";

export type DailySteps = { date: string; steps: number }; // date is YYYY-MM-DD
export type WearableImport = {
  source: "apple-health";
  importDate: string; // ISO timestamp of when the file was imported
  days: DailySteps[]; // ascending by date, one entry per day
  totalSteps: number;
};

/** Apple Health exports are ASCII XML, so characters ~= bytes. Refuse bigger files with a friendly error. */
export const MAX_APPLE_EXPORT_BYTES = 50 * 1024 * 1024;

export type ParseResult =
  | { ok: true; import: WearableImport }
  | { ok: false; error: string };

const STEP_TYPE = "HKQuantityTypeIdentifierStepCount";
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

// One <Record ...> tag at a time: attribute order varies, so each attribute is
// read from the tag on its own. Regex-only scan, so malformed XML can't throw.
function tagAttr(tag: string, name: string): string | null {
  const m = new RegExp(`${name}="([^"]*)"`).exec(tag);
  return m ? m[1] : null;
}

function cleanDay(raw: string | null): string | null {
  if (!raw) return null;
  const day = raw.slice(0, 10); // startDate looks like "2026-11-20 08:12:33 +0530"
  if (!ISO_DAY.test(day) || Number.isNaN(Date.parse(`${day}T00:00:00Z`))) return null;
  return day;
}

/** Sums step-count records per day. Never throws: bad input returns { ok: false }. */
export function parseAppleExport(xml: unknown): ParseResult {
  try {
    if (typeof xml !== "string" || xml.length === 0) {
      return { ok: false, error: "That file looks empty. Export your steps from the Health app and try again." };
    }
    if (xml.length > MAX_APPLE_EXPORT_BYTES) {
      return { ok: false, error: "That export is over 50 MB, which is too big to read here. Try a smaller date range." };
    }
    const perDay = new Map<string, number>();
    const recordTag = /<Record\b[^>]*>/g;
    let tag: RegExpExecArray | null;
    while ((tag = recordTag.exec(xml)) !== null) {
      if (tagAttr(tag[0], "type") !== STEP_TYPE) continue;
      const day = cleanDay(tagAttr(tag[0], "startDate"));
      const value = Number(tagAttr(tag[0], "value"));
      if (!day || !Number.isFinite(value) || value < 0) continue;
      perDay.set(day, (perDay.get(day) ?? 0) + Math.floor(value));
    }
    if (perDay.size === 0) {
      return { ok: false, error: "No step-count records found. Make sure this is an Apple Health export (export.xml)." };
    }
    const days: DailySteps[] = [...perDay.entries()]
      .map(([date, steps]) => ({ date, steps }))
      .sort((a, b) => (a.date < b.date ? -1 : 1));
    const totalSteps = days.reduce((sum, d) => sum + d.steps, 0);
    return { ok: true, import: { source: "apple-health", importDate: new Date().toISOString(), days, totalSteps } };
  } catch {
    return { ok: false, error: "Couldn't read that file. Make sure it is an Apple Health export (export.xml)." };
  }
}

const WEARABLES_KEY = "acl-wearables-v1";

function isImport(p: unknown): p is WearableImport {
  if (!p || typeof p !== "object") return false;
  const o = p as Record<string, unknown>;
  return (
    o.source === "apple-health" &&
    typeof o.importDate === "string" &&
    typeof o.totalSteps === "number" &&
    Array.isArray(o.days) &&
    o.days.every(
      (d) => !!d && typeof d === "object" &&
        typeof (d as DailySteps).date === "string" &&
        typeof (d as DailySteps).steps === "number",
    )
  );
}

/** Latest import, or null when missing/corrupt/denied. Never throws. */
export function loadWearableImport(store: StorageLike): WearableImport | null {
  try {
    const raw = store?.getItem(WEARABLES_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return isImport(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

/** Persists an import. Returns false when the store refuses (never throws). */
export function saveWearableImport(store: StorageLike, data: WearableImport): boolean {
  try {
    if (!store) return false;
    store.setItem(WEARABLES_KEY, JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
}

/** Deletes the import (back to sample data). Returns false when the store refuses (never throws). */
export function clearWearableImport(store: StorageLike): boolean {
  try {
    if (!store) return false;
    store.removeItem(WEARABLES_KEY);
    return true;
  } catch {
    return false;
  }
}
