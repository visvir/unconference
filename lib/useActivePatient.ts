"use client";

import { useSyncExternalStore } from "react";
import { patient } from "./patient";
import { loadActiveProfileSnapshot, toPatientData, weeksPostOp, type UserProfile } from "./profiles";
import { applyProtocol } from "./protocol";
import type { PatientData } from "./types";

const noop = () => () => {};

// The active user's data, or the Arjun sample when nobody signed up on this
// device yet. Real profiles train from the versioned protocol (phase set by
// weeks since surgery); the sample keeps its seeded plan and phases exactly.
// The server snapshot is always the sample, so the demo/eval path is unchanged.
export function useActivePatient(): { data: PatientData; isSample: boolean; profile: UserProfile | null } {
  const profile = useSyncExternalStore(noop, loadActiveProfileSnapshot, () => null);
  if (!profile) return { data: patient, isSample: true, profile: null };
  const base = toPatientData(profile, patient);
  const data = applyProtocol(
    base,
    weeksPostOp(profile.surgeryDate),
    { graft: profile.graft, meniscusRepair: profile.meniscusRepair },
  );
  return { data, isSample: false, profile };
}
