// Prints docs/PROTOCOL_REVIEW.md from data/protocol.json: the physio's review copy.
// Run: node --experimental-strip-types --no-warnings scripts/print-protocol.ts > docs/PROTOCOL_REVIEW.md
import { readFileSync } from "node:fs";
import { join } from "node:path";

interface Exercise {
  id: string; name: string; dose: string; kind: string; minutes?: number; priority?: number;
  limits?: { minWeek: number; grafts: string[] };
}
interface Phase {
  id: string; label: string; weeks: string; fromWeek: number; toWeek: number;
  goals: string[]; exercises: Exercise[]; criteria: string[];
  cautions: { text: string; when: string }[];
}
interface Proto { version: number; source: string; dosesProvisional: boolean; phases: Phase[] }

const proto = JSON.parse(readFileSync(join(import.meta.dirname, "..", "data", "protocol.json"), "utf8")) as Proto;

const L: string[] = [];
L.push(`# Protocol v${proto.version} — physio review copy`);
L.push("");
L.push(`> ${proto.source}`);
L.push("");
L.push("## Please confirm");
L.push("");
L.push("1. **Doses.** Every sets/reps/duration below is a provisional default. Strike or correct any that is wrong for that phase.");
L.push("2. **Holdbacks.** Only one coded rule so far: seated hamstring curls are hidden until week 12 for hamstring grafts. Flag any other exercise that needs graft-, week- or meniscus-gating.");
L.push("3. **Missing items.** Anything in your guide that a patient at that phase must do and is not listed?");
L.push("4. **Wording.** Anything a patient could misread and get hurt by? (This becomes their daily plan verbatim.)");
L.push("5. **Criteria.** Are the \"to move on\" checks right, and safe for patients to self-assess?");
L.push("");

for (const p of proto.phases) {
  L.push(`## ${p.label} (${p.weeks})`);
  L.push("");
  L.push(`Goals: ${p.goals.join("; ")}.`);
  L.push("");
  L.push("| Exercise | Dose | Type |");
  L.push("|---|---|---|");
  for (const e of p.exercises) {
    const flag = e.limits ? ` (held until week ${e.limits.minWeek} for ${e.limits.grafts.join(", ")})` : "";
    L.push(`| ${e.name} | ${e.dose}${flag} | ${e.kind} |`);
  }
  L.push("");
  L.push("**To move on:**");
  L.push("");
  for (const c of p.criteria) L.push(`- ${c}`);
  L.push("");
  L.push("**Cautions shown:**");
  L.push("");
  for (const c of p.cautions) L.push(`- _[${c.when}]_ ${c.text}`);
  L.push("");
}

console.log(L.join("\n"));
