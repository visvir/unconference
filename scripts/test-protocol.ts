// Tests for the versioned protocol (lib/protocol.ts + data/protocol.json). Run via `npm test`.
import {
  applyProtocol, cautionsFor, phaseForWeek, planForWeek, protocol,
} from "../lib/protocol.ts";

let failed = 0;
const ok = (cond: boolean, name: string) => {
  console.log(`${cond ? "✔" : "✘"} ${name}`);
  if (!cond) failed++;
};

// Shape of the data file itself
{
  ok(protocol.version === 1, "protocol is version 1");
  ok(protocol.dosesProvisional === true, "doses are flagged provisional");
  const ph = protocol.phases;
  ok(ph.length === 6, "six phases");
  ok(ph[0].fromWeek === 0, "first phase starts at week 0");
  ok(ph.every((p, i) => i === 0 || p.fromWeek === ph[i - 1].toWeek), "phases are contiguous");
  ok(ph.every((p) => p.goals.length > 0 && p.criteria.length > 0 && p.exercises.length > 0), "every phase has goals, criteria and exercises");
  const ids = ph.flatMap((p) => p.exercises.map((e) => e.id));
  ok(new Set(ids).size === ids.length, "exercise ids are unique");
  ok(ph.every((p) => p.exercises.every((e) => e.name && e.dose && (e.minutes ?? 0) > 0 && e.priority !== undefined)), "every exercise has name, dose, minutes and priority");
  ok(ph.every((p) => p.exercises.every((e) => e.kind === "loading" || e.kind === "protective" || e.kind === "recovery")), "exercise kinds are valid");
  ok(ph.every((p) => p.cautions.every((c) => c.text && ["all", "hamstring", "patellar", "quadriceps", "allograft", "meniscus"].includes(c.when))), "caution scopes are valid");
  ok(ph.every((p) => p.exercises.every((e) => !e.limits || (e.limits.minWeek > 0 && e.limits.grafts.length > 0))), "limits are well-formed");
}

// Week → phase mapping (MGH boundaries, made contiguous)
{
  const at = (w: number) => phaseForWeek(w).id;
  ok(at(0) === "m1_immediate", "week 0 is phase I");
  ok(at(2) === "m1_immediate", "week 2 is phase I");
  ok(at(3) === "m2_intermediate", "week 3 is phase II");
  ok(at(5) === "m2_intermediate", "week 5 is phase II");
  ok(at(6) === "m3_late", "week 6 is phase III");
  ok(at(8) === "m3_late", "week 8 is phase III");
  ok(at(9) === "m4_transitional", "week 9 is phase IV");
  ok(at(10) === "m4_transitional", "week 10 is phase IV");
  ok(at(11) === "m4_transitional", "week 11 is phase IV");
  ok(at(12) === "m5_running", "week 12 is phase V");
  ok(at(25) === "m5_running", "week 25 is phase V");
  ok(at(26) === "m6_sport", "week 26 is phase VI");
  ok(at(60) === "m6_sport", "week 60 is still phase VI");
  ok(at(-3) === "m1_immediate", "negative weeks clamp to phase I");
  ok(at(200) === "m6_sport", "far-future weeks clamp to phase VI");
}

// Graft-specific holdback: hamstring grafts wait until week 12 for resisted curls
{
  const has = (w: number, graft: "hamstring" | "patellar") =>
    planForWeek(w, { graft }).some((e) => e.id === "m3_hs_curl");
  ok(has(8, "hamstring") === false, "hamstring graft at week 8 skips the seated curl");
  ok(has(12, "hamstring") === true, "hamstring graft at week 12 gets the seated curl");
  ok(has(8, "patellar") === true, "patellar graft at week 8 keeps the seated curl");
  ok(planForWeek(0, { graft: "hamstring" }).some((e) => e.id === "m1_quad_sets"), "phase I plan has quad sets");
  ok(planForWeek(10, { graft: "hamstring" }).some((e) => e.id === "m4_squat"), "phase IV plan has bodyweight squats");
}

// Cautions filter by graft and meniscus repair
{
  const p1 = phaseForWeek(1);
  const ham = cautionsFor(p1, { graft: "hamstring", meniscusRepair: false });
  const pat = cautionsFor(p1, { graft: "patellar", meniscusRepair: false });
  ok(ham.some((c) => c.includes("6 weeks")), "hamstring graft sees the weight-bearing caution");
  ok(!pat.some((c) => c.includes("6 weeks")), "patellar graft does not see the hamstring caution");
  const men = cautionsFor(p1, { graft: "patellar", meniscusRepair: true });
  ok(men.some((c) => c.includes("Meniscus")), "meniscus repair sees the conservative-limits caution");
  ok(!pat.some((c) => c.includes("Meniscus")), "no meniscus repair hides that caution");
}

// applyProtocol swaps plan + phases, keeps identity and history
{
  const seed = {
    profile: { name: "Meera", weeksPostOp: 10 },
    sessions: [{ date: "2026-11-21" }],
    todayPlan: [{ id: "old" }],
    phases: [{ id: "old" }],
  } as unknown as Parameters<typeof applyProtocol>[0];
  const d = applyProtocol(seed, 10, { graft: "hamstring", meniscusRepair: false });
  ok(d.todayPlan.some((e) => e.id === "m4_squat"), "week-10 plan comes from phase IV");
  ok(!d.todayPlan.some((e) => e.id === "old"), "seeded plan is replaced");
  ok(d.phases?.length === 6 && d.phases[3].criteria?.length === 3, "phases come from the protocol with criteria");
  ok(d.sessions.length === 1 && d.profile.name === "Meera", "sessions and profile are untouched");
  ok(seed.todayPlan[0].id === "old", "seed is not mutated");
}

if (failed > 0) {
  console.error(`${failed} protocol check(s) failed`);
  process.exit(1);
}
console.log("protocol: all checks passed");
