// Real-profile check-in helpers. Pure: no storage, no network, no AI.
// Sample mode never reaches here — the sample keeps its seeded session.
import type { Session } from "./types.ts";

// Yesterday's training effort compared to the day before, as answered at check-in.
export type LoadAnswer = "less" | "same" | "more";

/** "More" means the patient trained harder yesterday; anything else did not. */
export function loadIncreasedFor(load: LoadAnswer): boolean {
  return load === "more";
}

/**
 * The session decidePlan should read. A real profile with an answered load
 * question gets loadIncreased from that answer; anything else (sample mode,
 * or the question left unanswered) keeps the seeded session untouched.
 */
export function effectiveYesterday(
  yesterday: Session,
  load: LoadAnswer | null,
  isSample: boolean,
): Session {
  if (isSample || load === null) return yesterday;
  return { ...yesterday, loadIncreased: loadIncreasedFor(load) };
}
