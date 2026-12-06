// Tests for local-first profiles (lib/profiles.ts). Run via `npm test`.
import {
  createProfile, getActiveProfile, listProfiles, loadActiveIdSnapshot, loadActiveProfileSnapshot,
  loadProfilesSnapshot, newProfileId, profileProblems, refreshProfileSnapshots,
  saveProfile, setActiveProfileId, toPatientData, weeksPostOp,
  type ProfileInput, type StorageLike, type UserProfile,
} from "../lib/profiles.ts";

let failed = 0;
const ok = (cond: boolean, name: string) => {
  console.log(`${cond ? "✔" : "✘"} ${name}`);
  if (!cond) failed++;
};

function fakeStore(): StorageLike & { dump: () => Record<string, string> } {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => (m.has(k) ? m.get(k)! : null),
    setItem: (k: string, v: string) => { m.set(k, v); },
    removeItem: (k: string) => { m.delete(k); },
    dump: () => Object.fromEntries(m),
  };
}

const throwingStore: StorageLike = {
  getItem: () => { throw new Error("denied"); },
  setItem: () => { throw new Error("denied"); },
  removeItem: () => { throw new Error("denied"); },
};

const INPUT: ProfileInput = {
  name: "  Meera  ",
  surgeryDate: "2026-09-13",
  surgicalLeg: "left",
  graft: "hamstring",
  meniscusRepair: true,
  surgeonName: " Dr. Rao ",
  physioName: "",
};

// Store round-trip
{
  const s = fakeStore();
  ok(listProfiles(s).length === 0, "empty store lists no profiles");
  ok(getActiveProfile(s) === null, "empty store has no active profile");
  const p = createProfile(INPUT);
  ok(p.name === "Meera" && p.surgeonName === "Dr. Rao", "create trims names");
  ok(p.id.startsWith("p_") && p.createdAt.length > 0, "create assigns id and timestamp");
  ok(saveProfile(s, p) === true, "save succeeds");
  ok(listProfiles(s).length === 1, "saved profile is listed");
  ok(setActiveProfileId(s, p.id) === true, "set active succeeds");
  ok(getActiveProfile(s)?.id === p.id, "active profile resolves");
  const again = { ...p, name: "Meera K" };
  saveProfile(s, again);
  ok(listProfiles(s).length === 1 && getActiveProfile(s)?.name === "Meera K", "save replaces by id");
  setActiveProfileId(s, null);
  ok(getActiveProfile(s) === null && listProfiles(s).length === 1, "clearing active keeps the profile");
}

// Corrupt and hostile stores never throw
{
  const s = fakeStore();
  s.setItem("acl-profiles-v1", "{not json");
  ok(listProfiles(s).length === 0, "corrupt JSON lists nothing");
  s.setItem("acl-profiles-v1", JSON.stringify([{ id: "x" }]));
  ok(listProfiles(s).length === 0, "shape-invalid entries are dropped");
  ok(listProfiles(throwingStore).length === 0, "denied store lists nothing");
  ok(getActiveProfile(throwingStore) === null, "denied store has no active profile");
  ok(saveProfile(throwingStore, createProfile(INPUT)) === false, "denied store reports save failure");
  ok(setActiveProfileId(null, "x") === false, "missing store reports failure");
  ok(listProfiles(null).length === 0, "missing store lists nothing");
}

ok(newProfileId() !== newProfileId(), "ids are unique");

// Validation
{
  ok(profileProblems(INPUT).length === 0, "valid input has no problems");
  ok(profileProblems({ ...INPUT, name: "  " }).length === 1, "blank name is a problem");
  ok(profileProblems({ ...INPUT, surgeryDate: "not-a-date" }).length === 1, "bad date is a problem");
  ok(profileProblems({ ...INPUT, surgeryDate: "2999-01-01" }).length === 1, "future date is a problem");
  const badLeg = { ...INPUT, surgicalLeg: "middle" } as unknown as ProfileInput;
  ok(profileProblems(badLeg).length === 1, "bad leg is a problem");
}

// Weeks since surgery (fixed "now": 2026-11-22T12:00:00Z)
{
  const now = Date.parse("2026-11-22T12:00:00Z");
  ok(weeksPostOp("2026-09-13", now) === 10, "70 days ago is week 10");
  ok(weeksPostOp("2026-11-22", now) === 0, "surgery day is week 0");
  ok(weeksPostOp("2026-11-16", now) === 0, "6 days ago is week 0");
  ok(weeksPostOp("2026-11-15", now) === 1, "7 days ago is week 1");
  ok(weeksPostOp("2026-12-01", now) === 0, "future date is week 0");
  ok(weeksPostOp("garbage", now) === 0, "invalid date is week 0");
}

// Overlay onto seeded data
{
  const seed = {
    profile: {
      id: "demo", name: "Arjun", surgicalLeg: "right", graft: "hamstring",
      meniscusRepair: false, surgeryDate: "2026-09-13", weeksPostOp: 10,
      surgeon: { name: "Demo", hospital: "Demo Hospital", whatsapp: "" }, physio: { name: "Demo" },
    },
    sessions: [{ date: "2026-11-21" }],
    todayPlan: [], week: { planned: 6, done: 4, missed: [] as string[] }, phases: [],
  } as unknown as Parameters<typeof toPatientData>[1];
  const p: UserProfile = { ...createProfile(INPUT), id: "p_1" };
  const d = toPatientData(p, seed);
  ok(d.profile.name === "Meera" && d.profile.surgicalLeg === "left", "identity fields come from the profile");
  ok(d.profile.meniscusRepair === true && d.profile.surgeryDate === "2026-09-13", "clinical fields come from the profile");
  ok(d.profile.surgeon.name === "Dr. Rao" && d.profile.physio.name === "Your physio", "blank care-team names get placeholders");
  ok(d.sessions.length === 1 && d.week?.planned === 6, "sessions and week stay seeded for now");
  ok(seed.profile.name === "Arjun", "seed is not mutated");
}

// Snapshots for useSyncExternalStore (module cache + explicit refresh)
{
  const s = fakeStore();
  const p = createProfile(INPUT);
  saveProfile(s, p);
  setActiveProfileId(s, p.id);
  refreshProfileSnapshots(s);
  ok(loadProfilesSnapshot().length === 1, "snapshot lists profiles after refresh");
  ok(loadActiveIdSnapshot() === p.id, "snapshot holds the active id after refresh");
  ok(loadActiveProfileSnapshot()?.name === "Meera", "active profile snapshot resolves");
  ok(loadProfilesSnapshot() === loadProfilesSnapshot(), "snapshot is referentially stable");
  refreshProfileSnapshots(fakeStore());
  ok(loadProfilesSnapshot().length === 0 && loadActiveProfileSnapshot() === null, "refresh with empty store clears snapshots");
}

if (failed > 0) {
  console.error(`${failed} profile check(s) failed`);
  process.exit(1);
}
console.log("profiles: all checks passed");
