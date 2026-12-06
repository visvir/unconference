// Local-first user profiles. No login, no database yet: each profile lives in the
// browser's localStorage, with its own history to follow in the next slice.
// All functions take the store as an argument so tests inject a fake; every read
// is parse-safe and never throws (private-mode browsers, corrupt data).
import type { Graft, PatientData } from "./types.ts";

export interface UserProfile {
  id: string;
  name: string;
  surgeryDate: string; // ISO date, YYYY-MM-DD
  surgicalLeg: "left" | "right";
  graft: Graft;
  meniscusRepair: boolean;
  surgeonName: string; // "" if unknown
  physioName: string; // "" if unknown
  createdAt: string; // ISO timestamp
}

export interface ProfileInput {
  name: string;
  surgeryDate: string;
  surgicalLeg: "left" | "right";
  graft: Graft;
  meniscusRepair: boolean;
  surgeonName: string;
  physioName: string;
}

export type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem"> | null | undefined;

const PROFILES_KEY = "acl-profiles-v1";
const ACTIVE_KEY = "acl-active-profile-v1";

export function newProfileId(): string {
  try {
    const c = globalThis.crypto as { randomUUID?: () => string } | undefined;
    if (c?.randomUUID) return `p_${c.randomUUID()}`;
  } catch { /* fall through */ }
  return `p_${Date.now().toString(36)}_${Math.floor(Math.random() * 1e9).toString(36)}`;
}

function isProfile(p: unknown): p is UserProfile {
  if (!p || typeof p !== "object") return false;
  const o = p as Record<string, unknown>;
  return (
    typeof o.id === "string" && o.id.length > 0 &&
    typeof o.name === "string" &&
    typeof o.surgeryDate === "string" &&
    (o.surgicalLeg === "left" || o.surgicalLeg === "right") &&
    typeof o.graft === "string" &&
    typeof o.meniscusRepair === "boolean" &&
    typeof o.surgeonName === "string" &&
    typeof o.physioName === "string" &&
    typeof o.createdAt === "string"
  );
}

export function listProfiles(store: StorageLike): UserProfile[] {
  try {
    const raw = store?.getItem(PROFILES_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isProfile);
  } catch {
    return [];
  }
}

/** Insert or replace by id. Returns false when the store refuses (never throws). */
export function saveProfile(store: StorageLike, profile: UserProfile): boolean {
  try {
    if (!store) return false;
    const rest = listProfiles(store).filter((p) => p.id !== profile.id);
    store.setItem(PROFILES_KEY, JSON.stringify([...rest, profile]));
    return true;
  } catch {
    return false;
  }
}

export function getActiveProfileId(store: StorageLike): string | null {
  try {
    return store?.getItem(ACTIVE_KEY) ?? null;
  } catch {
    return null;
  }
}

export function setActiveProfileId(store: StorageLike, id: string | null): boolean {
  try {
    if (!store) return false;
    if (id) store.setItem(ACTIVE_KEY, id);
    else store.removeItem(ACTIVE_KEY);
    return true;
  } catch {
    return false;
  }
}

export function getActiveProfile(store: StorageLike): UserProfile | null {
  const id = getActiveProfileId(store);
  if (!id) return null;
  return listProfiles(store).find((p) => p.id === id) ?? null;
}

export function createProfile(input: ProfileInput): UserProfile {
  return {
    id: newProfileId(),
    name: input.name.trim(),
    surgeryDate: input.surgeryDate,
    surgicalLeg: input.surgicalLeg,
    graft: input.graft,
    meniscusRepair: input.meniscusRepair,
    surgeonName: input.surgeonName.trim(),
    physioName: input.physioName.trim(),
    createdAt: new Date().toISOString(),
  };
}

/** Form validation. Empty array = valid. Pure, so the page and tests share it. */
export function profileProblems(input: ProfileInput): string[] {
  const problems: string[] = [];
  if (!input.name.trim()) problems.push("Please add your name.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.surgeryDate) || Number.isNaN(Date.parse(`${input.surgeryDate}T00:00:00Z`))) {
    problems.push("Please pick your surgery date.");
  } else if (input.surgeryDate > new Date().toISOString().slice(0, 10)) {
    problems.push("Surgery date can't be in the future.");
  }
  if (input.surgicalLeg !== "left" && input.surgicalLeg !== "right") {
    problems.push("Please pick your operated leg.");
  }
  return problems;
}

/** Whole weeks between surgery date and now. Future or invalid dates give 0. */
export function weeksPostOp(surgeryDate: string, nowMs: number = Date.now()): number {
  const op = Date.parse(`${surgeryDate}T00:00:00Z`);
  if (Number.isNaN(op)) return 0;
  return Math.max(0, Math.floor((nowMs - op) / (7 * 86400000)));
}

// In-memory copies give useSyncExternalStore stable snapshots (same convention as
// lib/flow.ts); storage survives reloads. Same-tab writes must call
// refreshProfileSnapshots, because no storage event fires in the writing tab.
let cachedProfiles: UserProfile[] | undefined;
let cachedActiveId: string | null | undefined;

function browserStore(): StorageLike {
  return typeof localStorage === "undefined" ? null : localStorage;
}

export function loadProfilesSnapshot(): UserProfile[] {
  if (cachedProfiles !== undefined) return cachedProfiles;
  cachedProfiles = listProfiles(browserStore());
  return cachedProfiles;
}

export function loadActiveIdSnapshot(): string | null {
  if (cachedActiveId !== undefined) return cachedActiveId;
  cachedActiveId = getActiveProfileId(browserStore());
  return cachedActiveId;
}

export function loadActiveProfileSnapshot(): UserProfile | null {
  const id = loadActiveIdSnapshot();
  if (!id) return null;
  return loadProfilesSnapshot().find((p) => p.id === id) ?? null;
}

export function refreshProfileSnapshots(store: StorageLike): void {
  cachedProfiles = listProfiles(store);
  cachedActiveId = getActiveProfileId(store);
}

// Overlay a real profile onto the seeded sample data. Sessions, plan and phases
// stay seeded until the history slice; identity fields become the user's own.
export function toPatientData(profile: UserProfile, seed: PatientData): PatientData {
  return {
    ...seed,
    profile: {
      ...seed.profile,
      id: profile.id,
      name: profile.name,
      surgicalLeg: profile.surgicalLeg,
      graft: profile.graft,
      meniscusRepair: profile.meniscusRepair,
      surgeryDate: profile.surgeryDate,
      weeksPostOp: weeksPostOp(profile.surgeryDate),
      surgeon: { ...seed.profile.surgeon, name: profile.surgeonName || "Your surgeon" },
      physio: { name: profile.physioName || "Your physio" },
    },
  };
}
