// Tests for the Apple Health export import (lib/wearables.ts). Run via `npm test`.
import {
  clearWearableImport, loadWearableImport, MAX_APPLE_EXPORT_BYTES,
  parseAppleExport, saveWearableImport,
  type WearableImport,
} from "../lib/wearables.ts";
import type { StorageLike } from "../lib/profiles.ts";

let failed = 0;
const ok = (cond: boolean, name: string, detail = "") => {
  console.log(`${cond ? "✔" : "✘"} ${name}${!cond && detail ? ` — ${detail}` : ""}`);
  if (!cond) failed++;
};

function fakeStore(): StorageLike & { seed: (k: string, v: string) => void } {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => (m.has(k) ? m.get(k)! : null),
    setItem: (k: string, v: string) => { m.set(k, v); },
    removeItem: (k: string) => { m.delete(k); },
    seed: (k: string, v: string) => { m.set(k, v); },
  };
}

const throwingStore: StorageLike = {
  getItem: () => { throw new Error("denied"); },
  setItem: () => { throw new Error("denied"); },
  removeItem: () => { throw new Error("denied"); },
};

const STEP = (start: string, value: string, extra = "") =>
  `<Record type="HKQuantityTypeIdentifierStepCount" sourceName="iPhone" startDate="${start}" endDate="${start}" value="${value}"${extra}/>`;

const FIXTURE = [
  '<HealthData locale="en_IN">',
  STEP("2026-11-20 08:00:00 +0530", "1200"),
  STEP("2026-11-20 19:00:00 +0530", "800"), // same day aggregates
  STEP("2026-11-21 09:30:00 +0530", "9240"),
  '<Record type="HKQuantityTypeIdentifierHeartRate" startDate="2026-11-21 09:30:00 +0530" value="64"/>', // other types ignored
  STEP("2026-11-21 10:00:00 +0530", "not-a-number"), // bad values ignored
  STEP("garbage-date", "100"), // bad dates ignored
  "</HealthData>",
].join("\n");

console.log("# wearables");
{
  const r = parseAppleExport(FIXTURE);
  ok(r.ok === true, "fixture parses");
  if (r.ok) {
    ok(r.import.source === "apple-health", "source is apple-health");
    ok(r.import.days.length === 2, "two days", JSON.stringify(r.import.days));
    ok(r.import.days[0].date === "2026-11-20" && r.import.days[0].steps === 2000, "same-day records aggregate");
    ok(r.import.days[1].date === "2026-11-21" && r.import.days[1].steps === 9240, "other types and bad values ignored");
    ok(r.import.totalSteps === 11240, "total sums the days");
    ok(typeof r.import.importDate === "string" && r.import.importDate.length > 0, "import is timestamped");
  } else {
    ok(false, "fixture parses", r.error);
  }
}

{
  const empty = parseAppleExport("<HealthData></HealthData>");
  ok(empty.ok === false && empty.error.includes("No step-count"), "no records -> friendly error", empty.ok ? "parsed" : empty.error);
  const blank = parseAppleExport("");
  ok(blank.ok === false, "empty file -> friendly error");
  const wrongType = parseAppleExport(42);
  ok(wrongType.ok === false, "non-string input -> friendly error, never throws");
  const malformed = parseAppleExport("<HealthData><Record type=\"HKQuantityTypeIdentifierStepCount\" startDate=\"2026-11-21 09:00:00 +0530\" value=\"500\"");
  ok(malformed.ok === false, "truncated tag -> friendly error, never throws");
  const tagSoup = parseAppleExport("<Record><Record><HealthData>{{{");
  ok(tagSoup.ok === false, "tag soup -> friendly error, never throws");
  const huge = "x".repeat(MAX_APPLE_EXPORT_BYTES + 1);
  const big = parseAppleExport(huge);
  ok(big.ok === false && big.error.includes("50 MB"), "oversized input refused with 50 MB message", big.ok ? "parsed" : big.error);
}

// Store round-trip, same StorageLike pattern as profiles
{
  const s = fakeStore();
  ok(loadWearableImport(s) === null, "empty store loads nothing");
  const r = parseAppleExport(FIXTURE);
  if (!r.ok) {
    ok(false, "fixture parses for store test", r.error);
  } else {
    ok(saveWearableImport(s, r.import) === true, "save succeeds");
    const back = loadWearableImport(s);
    ok(back !== null && back.totalSteps === 11240 && back.days.length === 2, "saved import loads back");
    ok(clearWearableImport(s) === true, "clear succeeds");
    ok(loadWearableImport(s) === null, "cleared store loads nothing");
  }
  s.seed("acl-wearables-v1", "{not json");
  ok(loadWearableImport(s) === null, "corrupt JSON loads nothing");
  s.seed("acl-wearables-v1", JSON.stringify({ source: "apple-health", days: [{ date: 1 }] }));
  ok(loadWearableImport(s) === null, "shape-invalid import is dropped");
  ok(loadWearableImport(throwingStore) === null, "denied store loads nothing");
  const fake: WearableImport = { source: "apple-health", importDate: "x", days: [], totalSteps: 0 };
  ok(saveWearableImport(throwingStore, fake) === false, "denied store reports save failure");
  ok(clearWearableImport(throwingStore) === false, "denied store reports clear failure");
  ok(saveWearableImport(null, fake) === false, "missing store reports save failure");
  ok(loadWearableImport(null) === null, "missing store loads nothing");
}

if (failed > 0) {
  console.error(`${failed} wearable check(s) failed`);
  process.exit(1);
}
console.log("wearables: all checks passed");
