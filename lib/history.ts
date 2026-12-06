// Per-profile history: real sessions plus check-ins, in the browser's
// localStorage. Same conventions as lib/profiles.ts: every function takes the
// store as an argument so tests inject a fake, every read is parse-safe and
// never throws (private-mode browsers, corrupt data).
//
// Sessions grow ONLY from ROM measurements (one per day, re-measuring updates
// the day); check-ins never create sessions. The sample profile never touches
// this store, so sample-mode output stays byte-identical.
import type { Session, Swelling } from "./types.ts";
import type { StorageLike } from "./profiles.ts";

export const HISTORY_KEY = "acl-history-v1";

export interface StoredCheckIn {
  date: string; // ISO date, YYYY-MM-DD
  text: string;
  swelling: Swelling;
  decision: "deload" | "proceed";
  reasons: string[];
}

interface ProfileHistory {
  sessions: Session[];
  checkIns: StoredCheckIn[];
}

type HistoryMap = Record<string, ProfileHistory>;

export function todayISO(d: Date = new Date()): string {
  return d.toISOString().slice(0, 10);
}

function isSwelling(s: unknown): s is Swelling {
  return s === "less" || s === "same" || s === "more";
}

function isSession(s: unknown): s is Session {
  if (!s || typeof s !== "object") return false;
  const o = s as Record<string, unknown>;
  return (
    typeof o.date === "string" &&
    typeof o.flexionDeg === "number" && Number.isFinite(o.flexionDeg) &&
    typeof o.extensionDeg === "number" && Number.isFinite(o.extensionDeg) &&
    typeof o.pain === "number" && Number.isFinite(o.pain) &&
    isSwelling(o.swelling) &&
    Array.isArray(o.exercises) &&
    typeof o.loadIncreased === "boolean" &&
    (o.note === undefined || typeof o.note === "string")
  );
}

function isCheckIn(c: unknown): c is StoredCheckIn {
  if (!c || typeof c !== "object") return false;
  const o = c as Record<string, unknown>;
  return (
    typeof o.date === "string" &&
    typeof o.text === "string" &&
    isSwelling(o.swelling) &&
    (o.decision === "deload" || o.decision === "proceed") &&
    Array.isArray(o.reasons)
  );
}

function loadAll(store: StorageLike): HistoryMap {
  try {
    const raw = store?.getItem(HISTORY_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: HistoryMap = {};
    for (const [id, h] of Object.entries(parsed as Record<string, unknown>)) {
      if (!h || typeof h !== "object") continue;
      const hh = h as { sessions?: unknown; checkIns?: unknown };
      out[id] = {
        sessions: Array.isArray(hh.sessions) ? hh.sessions.filter(isSession) : [],
        checkIns: Array.isArray(hh.checkIns) ? hh.checkIns.filter(isCheckIn) : [],
      };
    }
    return out;
  } catch {
    return {};
  }
}

/** All stored sessions for one profile, oldest first. Never throws. */
export function listSessions(store: StorageLike, profileId: string): Session[] {
  return loadAll(store)[profileId]?.sessions ?? [];
}

/** All stored check-ins for one profile, oldest first. Never throws. */
export function listCheckIns(store: StorageLike, profileId: string): StoredCheckIn[] {
  return loadAll(store)[profileId]?.checkIns ?? [];
}

/** Newest-first slice of check-ins for the progress page. Never throws. */
export function lastCheckIns(store: StorageLike, profileId: string, n = 3): StoredCheckIn[] {
  return listCheckIns(store, profileId).slice(-n).reverse();
}

function writeAll(store: StorageLike, map: HistoryMap): boolean {
  try {
    if (!store) return false;
    store.setItem(HISTORY_KEY, JSON.stringify(map));
    return true;
  } catch {
    return false;
  }
}

/**
 * Store a ROM-measured session. One session per day: re-measuring the same
 * day updates it, so the chart and the past-sessions list never hold
 * duplicates. Returns false for invalid sessions or when the store refuses.
 */
export function appendSession(store: StorageLike, profileId: string, session: Session): boolean {
  try {
    if (!store || !isSession(session)) return false;
    const map = loadAll(store);
    const prev = map[profileId]?.sessions ?? [];
    const rest = prev.filter((s) => s.date !== session.date);
    const sessions = [...rest, session].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    map[profileId] = { sessions, checkIns: map[profileId]?.checkIns ?? [] };
    return writeAll(store, map);
  } catch {
    return false;
  }
}

/** Store one check-in with its plan decision. Never throws. */
export function appendCheckIn(store: StorageLike, profileId: string, checkIn: StoredCheckIn): boolean {
  try {
    if (!store || !isCheckIn(checkIn) || !checkIn.text.trim()) return false;
    const map = loadAll(store);
    map[profileId] = {
      sessions: map[profileId]?.sessions ?? [],
      checkIns: [...(map[profileId]?.checkIns ?? []), checkIn],
    };
    return writeAll(store, map);
  } catch {
    return false;
  }
}

/**
 * Build the session a ROM measurement appends. Only the bend is measured;
 * extension and pain are unknown (stored as 0), load never increases from a
 * photo, and the note records the provenance.
 */
export function sessionFromRom(flexionDeg: number, date: string = todayISO()): Session {
  return {
    date,
    flexionDeg,
    extensionDeg: 0,
    pain: 0,
    swelling: "same",
    exercises: [],
    loadIncreased: false,
    note: "Measured from a photo.",
  };
}

/** The rule's "yesterday" for a real profile with no sessions yet: no load. */
export function syntheticYesterday(date: string = todayISO()): Session {
  return { ...sessionFromRom(0, date), flexionDeg: 0, note: undefined };
}

// Empty-state helpers: real profiles start with zero sessions, so every
// sessions access goes through these instead of indexing the array.
/** True when there is at least one session. Never throws. */
export function hasSessions(sessions: Session[] | null | undefined): boolean {
  try {
    return Array.isArray(sessions) && sessions.length > 0;
  } catch {
    return false;
  }
}

/** The latest session, or null when there are none. Never throws. */
export function lastSession(sessions: Session[] | null | undefined): Session | null {
  try {
    if (!Array.isArray(sessions) || sessions.length === 0) return null;
    return sessions[sessions.length - 1] ?? null;
  } catch {
    return null;
  }
}

/** The earliest session, or null when there are none. Never throws. */
export function firstSession(sessions: Session[] | null | undefined): Session | null {
  try {
    if (!Array.isArray(sessions) || sessions.length === 0) return null;
    return sessions[0] ?? null;
  } catch {
    return null;
  }
}

// In-memory copy gives useSyncExternalStore stable snapshots (same convention
// as lib/profiles.ts); storage survives reloads. Same-tab writers must call
// refreshHistorySnapshots, because no storage event fires in the writing tab.
let cached: HistoryMap | undefined;

function browserStore(): StorageLike {
  return typeof localStorage === "undefined" ? null : localStorage;
}

function snapshot(): HistoryMap {
  if (cached !== undefined) return cached;
  cached = loadAll(browserStore());
  return cached;
}

/** This profile's sessions for rendering (stable reference, [] when none). */
export function loadSessionsSnapshot(profileId: string | null | undefined): Session[] {
  if (!profileId) return EMPTY_SESSIONS;
  return snapshot()[profileId]?.sessions ?? EMPTY_SESSIONS;
}

/** This profile's check-ins for rendering (stable reference, [] when none). */
export function loadCheckInsSnapshot(profileId: string | null | undefined): StoredCheckIn[] {
  if (!profileId) return EMPTY_CHECKINS;
  return snapshot()[profileId]?.checkIns ?? EMPTY_CHECKINS;
}

const EMPTY_SESSIONS: Session[] = [];
const EMPTY_CHECKINS: StoredCheckIn[] = [];

export function refreshHistorySnapshots(store: StorageLike): void {
  cached = loadAll(store);
}
