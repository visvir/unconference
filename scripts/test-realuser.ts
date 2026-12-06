// Tests for lib/realUser.ts (the check-in load mapper). Run via `npm test`.
import { effectiveYesterday, loadIncreasedFor } from "../lib/realUser.ts";
import type { Session } from "../lib/types.ts";

let failed = 0;
const ok = (cond: boolean, name: string) => {
  console.log(`${cond ? "✔" : "✘"} ${name}`);
  if (!cond) failed++;
};

const sess = (loadIncreased: boolean) =>
  ({ date: "2026-11-21", loadIncreased, note: "Did extra squats" }) as Session;

// Answer → flag mapping
{
  ok(loadIncreasedFor("more") === true, "more maps to loadIncreased:true");
  ok(loadIncreasedFor("less") === false, "less maps to loadIncreased:false");
  ok(loadIncreasedFor("same") === false, "same maps to loadIncreased:false");
}

// Real profiles: the answer overrides the seeded flag, nothing else changes
{
  const y = sess(true);
  const eff = effectiveYesterday(y, "less", false);
  ok(eff.loadIncreased === false, "real + less clears the seeded flag");
  ok(eff.note === y.note && eff.date === y.date, "real override keeps other fields");
  ok(y.loadIncreased === true, "seed is not mutated");
}
{
  const y = sess(false);
  ok(effectiveYesterday(y, "more", false).loadIncreased === true, "real + more sets the flag");
  ok(effectiveYesterday(y, "same", false).loadIncreased === false, "real + same gives false");
}

// Sample mode and unanswered questions keep the seeded session untouched
{
  const y = sess(true);
  ok(effectiveYesterday(y, "more", true) === y, "sample keeps seeded yesterday even when answered");
  ok(effectiveYesterday(y, null, true) === y, "sample + unanswered keeps seeded yesterday");
  ok(effectiveYesterday(y, null, false) === y, "real + unanswered keeps seeded yesterday");
}

if (failed > 0) {
  console.error(`${failed} realuser check(s) failed`);
  process.exit(1);
}
console.log("realuser: all checks passed");
