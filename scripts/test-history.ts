// Tests for per-profile history (lib/history.ts). Run via `npm test`.
import {
  appendCheckIn, appendSession, firstSession, hasSessions, HISTORY_KEY,
  lastCheckIns, lastSession, listCheckIns, listSessions,
  loadCheckInsSnapshot, loadSessionsSnapshot, refreshHistorySnapshots,
  sessionFromRom, syntheticYesterday, todayISO,
  type StoredCheckIn,
} from "../lib/history.ts";
import type { StorageLike } from "../lib/profiles.ts";
import type { Session } from "../lib/types.ts";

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

const session = (date: string, flexionDeg = 120): Session => ({
  date, flexionDeg, extensionDeg: 0, pain: 2, swelling: "same",
  exercises: [], loadIncreased: false,
});
const checkIn = (date: string, text = "knee feels ok"): StoredCheckIn => ({
  date, text, swelling: "same", decision: "proceed", reasons: ["No warning signs today"],
});

// Session round-trip, per-profile isolation, date ordering
{
  const s = fakeStore();
  ok(listSessions(s, "p_1").length === 0, "empty store lists no sessions");
  ok(appendSession(s, "p_1", session("2026-12-02", 120)) === true, "append first session succeeds");
  ok(appendSession(s, "p_1", session("2026-12-01", 115)) === true, "append earlier session succeeds");
  const all = listSessions(s, "p_1");
  ok(all.length === 2 && all[0].date === "2026-12-01" && all[1].date === "2026-12-02", "sessions stay oldest-first");
  ok(listSessions(s, "p_2").length === 0, "other profiles see nothing");
  ok(appendSession(s, "p_1", session("2026-12-02", 125)) === true, "re-measuring the same day succeeds");
  const up = listSessions(s, "p_1");
  ok(up.length === 2 && up[1].flexionDeg === 125, "same-day re-measure updates instead of duplicating");
  ok(s.dump()[HISTORY_KEY] !== undefined, "history persists under acl-history-v1");
}

// Check-in round-trip plus last-3
{
  const s = fakeStore();
  for (let d = 1; d <= 5; d++) {
    appendCheckIn(s, "p_1", checkIn(`2026-12-0${d}`, `day ${d}`));
  }
  ok(listCheckIns(s, "p_1").length === 5, "five check-ins stored");
  const last3 = lastCheckIns(s, "p_1");
  ok(last3.length === 3 && last3[0].text === "day 5" && last3[2].text === "day 3", "last 3 are newest-first");
  ok(lastCheckIns(s, "p_1", 2).length === 2, "lastCheckIns honours n");
  ok(listCheckIns(s, "p_2").length === 0, "check-ins are per-profile");
  appendSession(s, "p_1", session("2026-12-01"));
  ok(listCheckIns(s, "p_1").length === 5, "adding a session keeps check-ins");
  ok(listSessions(s, "p_1").length === 1, "adding check-ins never creates sessions");
}

// Invalid writes are refused, never stored
{
  const s = fakeStore();
  ok(appendSession(s, "p_1", { date: "x" } as unknown as Session) === false, "shape-invalid session refused");
  ok(appendSession(s, "p_1", session("2026-12-01", Number.NaN)) === false, "NaN flexion refused");
  ok(appendCheckIn(s, "p_1", { ...checkIn("2026-12-01"), text: "   " }) === false, "blank check-in refused");
  ok(appendCheckIn(s, "p_1", { ...checkIn("2026-12-01"), decision: "maybe" } as unknown as StoredCheckIn) === false, "bad decision refused");
  ok(listSessions(s, "p_1").length === 0 && listCheckIns(s, "p_1").length === 0, "refused writes store nothing");
}

// Corrupt and hostile stores never throw
{
  const s = fakeStore();
  s.setItem(HISTORY_KEY, "{not json");
  ok(listSessions(s, "p_1").length === 0, "corrupt JSON lists no sessions");
  ok(listCheckIns(s, "p_1").length === 0, "corrupt JSON lists no check-ins");
  ok(appendSession(s, "p_1", session("2026-12-01")) === true, "write over corrupt store recovers");
  ok(listSessions(s, "p_1").length === 1, "recovered store holds the new session");
  s.setItem(HISTORY_KEY, JSON.stringify({ p_1: { sessions: [{ date: "x" }, session("2026-12-02")], checkIns: "nope" } }));
  const mixed = listSessions(s, "p_1");
  ok(mixed.length === 1 && mixed[0].date === "2026-12-02", "shape-invalid sessions are dropped");
  ok(listCheckIns(s, "p_1").length === 0, "non-array check-ins read as empty");
  s.setItem(HISTORY_KEY, JSON.stringify(["not", "a", "map"]));
  ok(listSessions(s, "p_1").length === 0, "non-object root reads as empty");
  ok(listSessions(throwingStore, "p_1").length === 0, "denied store lists no sessions");
  ok(listCheckIns(null, "p_1").length === 0, "missing store lists no check-ins");
  ok(appendSession(throwingStore, "p_1", session("2026-12-01")) === false, "denied store reports failure");
  ok(appendCheckIn(null, "p_1", checkIn("2026-12-01")) === false, "missing store reports failure");
}

// ROM-derived sessions and the synthetic yesterday
{
  const r = sessionFromRom(120, "2026-12-06");
  ok(r.flexionDeg === 120 && r.date === "2026-12-06", "sessionFromRom keeps the measurement and date");
  ok(r.loadIncreased === false && r.exercises.length === 0, "ROM session carries no load and no exercises");
  ok(typeof r.note === "string" && r.note.length > 0, "ROM session records its provenance");
  const y = syntheticYesterday("2026-12-06");
  ok(y.loadIncreased === false, "synthetic yesterday never raises load");
  ok(/^\d{4}-\d{2}-\d{2}$/.test(todayISO()), "todayISO is a calendar date");
}

// Empty-state helpers
{
  const two = [session("2026-12-01"), session("2026-12-02")];
  ok(hasSessions(two) === true, "two sessions counts as having sessions");
  ok(hasSessions([]) === false, "empty array has no sessions");
  ok(hasSessions(null) === false && hasSessions(undefined) === false, "null store reads as empty");
  ok(lastSession(two)?.date === "2026-12-02", "lastSession returns the latest");
  ok(firstSession(two)?.date === "2026-12-01", "firstSession returns the earliest");
  ok(lastSession([]) === null && firstSession(null) === null, "empty reads give null, never throw");
}

// Snapshots for useSyncExternalStore (module cache + explicit refresh)
{
  const s = fakeStore();
  appendSession(s, "p_1", session("2026-12-01"));
  appendCheckIn(s, "p_1", checkIn("2026-12-01"));
  refreshHistorySnapshots(s);
  ok(loadSessionsSnapshot("p_1").length === 1, "snapshot holds sessions after refresh");
  ok(loadCheckInsSnapshot("p_1").length === 1, "snapshot holds check-ins after refresh");
  ok(loadSessionsSnapshot("p_2").length === 0, "snapshot is per-profile");
  ok(loadSessionsSnapshot(null).length === 0 && loadCheckInsSnapshot(undefined).length === 0, "missing id snapshots are empty");
  ok(loadSessionsSnapshot("p_1") === loadSessionsSnapshot("p_1"), "session snapshot is referentially stable");
  ok(loadCheckInsSnapshot("p_1") === loadCheckInsSnapshot("p_1"), "check-in snapshot is referentially stable");
  refreshHistorySnapshots(fakeStore());
  ok(loadSessionsSnapshot("p_1").length === 0 && loadCheckInsSnapshot("p_1").length === 0, "refresh with empty store clears snapshots");
}

if (failed > 0) {
  console.error(`${failed} history check(s) failed`);
  process.exit(1);
}
console.log("history: all checks passed");
