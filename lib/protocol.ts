// Versioned rehab protocol (data/protocol.json, derived from the MGH guide in our
// own words). Pure lookup: week → phase → plan. Graft/meniscus rules stay in code
// and are tested, following "AI observes, code decides".
import protocolJson from "../data/protocol.json" with { type: "json" };
import type { Exercise, Graft, PatientData, Phase } from "./types.ts";

export interface ProtocolCaution {
  text: string;
  when: "all" | Graft | "meniscus";
}

export interface ProtocolExercise extends Exercise {
  limits?: { minWeek: number; grafts: Graft[] }; // held back until minWeek for these grafts
}

export interface ProtocolPhase extends Phase {
  exercises: ProtocolExercise[];
  criteria: string[];
  cautions: ProtocolCaution[];
}

export interface Protocol {
  version: number;
  source: string;
  dosesProvisional: boolean;
  phases: ProtocolPhase[];
}

export const protocol = protocolJson as Protocol;

export function phaseForWeek(weeks: number, phases: ProtocolPhase[] = protocol.phases): ProtocolPhase {
  const w = Math.max(0, Math.floor(weeks));
  return phases.find((p) => p.fromWeek <= w && w < p.toWeek) ?? phases[phases.length - 1];
}

// The phase's exercises minus anything held back for this graft at this week.
export function planForWeek(weeks: number, opts: { graft: Graft }): Exercise[] {
  const w = Math.max(0, Math.floor(weeks));
  return phaseForWeek(w).exercises.filter((e) => {
    if (!e.limits || !e.limits.grafts.includes(opts.graft)) return true;
    return w >= e.limits.minWeek;
  });
}

export function cautionsFor(
  phase: ProtocolPhase,
  opts: { graft: Graft; meniscusRepair: boolean },
): string[] {
  return phase.cautions
    .filter((c) => c.when === "all" || c.when === opts.graft || (c.when === "meniscus" && opts.meniscusRepair))
    .map((c) => c.text);
}

// Real profiles train from the protocol; the sample keeps its seeded plan.
export function applyProtocol(
  data: PatientData,
  weeks: number,
  opts: { graft: Graft; meniscusRepair: boolean },
): PatientData {
  return {
    ...data,
    todayPlan: planForWeek(weeks, opts),
    phases: protocol.phases.map((p) => ({
      id: p.id,
      label: p.label,
      weeks: p.weeks,
      fromWeek: p.fromWeek,
      toWeek: p.toWeek,
      goals: p.goals,
      criteria: p.criteria,
    })),
  };
}
