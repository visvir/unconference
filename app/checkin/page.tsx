"use client";

import Link from "next/link";
import { useMemo, useRef, useState, useSyncExternalStore } from "react";
import { isDemo, loadAudit, loadNotes } from "@/lib/flow";
import { applyNotes } from "@/lib/notes";
import QuickPlan from "@/components/QuickPlan";
import VoiceInput from "@/components/VoiceInput";
import AudioPlay from "@/components/AudioPlay";
import { planClip, restPlaylist, safetyPlaylist } from "@/lib/audio";
import { transcriptFor } from "@/lib/audio-clips";
import { useActivePatient } from "@/lib/useActivePatient";
import { appendCheckIn, lastSession, refreshHistorySnapshots, syntheticYesterday, todayISO } from "@/lib/history";
import { checkRedFlags, decidePlan } from "@/lib/rules";
import { cautionsFor, phaseForWeek } from "@/lib/protocol";
import { effectiveYesterday } from "@/lib/realUser";
import type { LoadAnswer } from "@/lib/realUser";
import Cautions from "@/components/Cautions";
import type { DailyPlan, RedFlagResult, Swelling } from "@/lib/types";

const EXAMPLE = "Kal squats badhaye the, aaj knee thoda swollen aur stairs pe khichav";
const noop = () => () => {};

export default function CheckInPage() {
  const { data: patient, isSample, profile } = useActivePatient();
  const demo = useSyncExternalStore(noop, isDemo, () => false);
  const audit = useSyncExternalStore(noop, loadAudit, () => null);
  const notes = useSyncExternalStore(noop, loadNotes, () => null);
  const [text, setText] = useState("");
  const [swelling, setSwelling] = useState<Swelling | null>(null);
  const [load, setLoad] = useState<LoadAnswer | null>(null);
  const [redFlag, setRedFlag] = useState<RedFlagResult | null>(null);
  const [plan, setPlan] = useState<DailyPlan | null>(null);
  const [explaining, setExplaining] = useState(false);
  const [needSwelling, setNeedSwelling] = useState(false);
  const planRef = useRef<HTMLElement>(null);
  const reqId = useRef(0); // ignore late explanations after the user edits the check-in

  // The sample keeps its seeded yesterday. A real profile sees its last real
  // session, or a synthetic no-load day when nothing is recorded yet.
  const yesterday = isSample
    ? patient.sessions[patient.sessions.length - 1]
    : (lastSession(patient.sessions) ?? syntheticYesterday());
  // Real profiles answer the load question; the sample keeps its seeded session.
  const effective = useMemo(
    () => effectiveYesterday(yesterday, load, isSample),
    [yesterday, load, isSample],
  );
  const cautions = useMemo(
    () =>
      cautionsFor(phaseForWeek(patient.profile.weeksPostOp), {
        graft: patient.profile.graft,
        meniscusRepair: patient.profile.meniscusRepair,
      }),
    [patient.profile],
  );
  const q = demo ? "?demo=1" : "";
  const base = useMemo(
    () => (notes ? applyNotes(patient.todayPlan, notes.instructions) : { exercises: patient.todayPlan, changes: [] }),
    [notes, patient.todayPlan], // todayPlan is the seeded array: same reference every render
  );
  const maxSev = useMemo(
    () => (audit?.video_usable ? Math.max(0, ...audit.findings.map((f) => f.severity)) : null),
    [audit],
  );
  const planClips = plan
    ? plan.exercises.length === 0
      ? restPlaylist()
      : [planClip(plan.decision)]
    : [];

  async function submit() {
    if (!text.trim()) return;
    // 1. Red flags first. Deterministic, they stop the flow, and they don't wait for the swelling answer.
    const rf = checkRedFlags(text);
    if (rf.hit) {
      setRedFlag(rf);
      return;
    }
    if (!swelling) {
      setNeedSwelling(true);
      return;
    }
    // 2. Fixed rule decides the plan.
    const p = decidePlan(effective, { text, swelling }, audit, base.exercises);
    setPlan(p);
    // Real profiles keep every check-in and its decision; the sample keeps nothing.
    if (!isSample && profile) {
      const store = typeof localStorage === "undefined" ? null : localStorage;
      appendCheckIn(store, profile.id, {
        date: todayISO(),
        text: text.trim(),
        swelling,
        decision: p.decision,
        reasons: p.reasons,
      });
      refreshHistorySnapshots(store);
    }
    setTimeout(() => planRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 100);
    // 3. The model only explains it, in the patient's language.
    const id = ++reqId.current;
    setExplaining(true);
    try {
      const res = await fetch("/api/explain", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          checkInText: text,
          decision: p.decision,
          reasons: p.reasons,
          kept: p.exercises.map((e) => e.name),
          removed: p.removed.map((e) => e.name),
          demo,
        }),
      });
      const json = res.ok ? await res.json() : {};
      if (id === reqId.current) setPlan({ ...p, explanation: json.explanation || fallbackExplanation(p) });
    } catch {
      if (id === reqId.current) setPlan({ ...p, explanation: fallbackExplanation(p) });
    } finally {
      if (id === reqId.current) setExplaining(false);
    }
  }

  if (redFlag) {
    // Safety stop, in the app's own calm style: no plan is given, and it says clearly who to call.
    const stopClips = safetyPlaylist(redFlag.matched);
    return (
      <main className="mx-auto w-full max-w-md flex-1 px-4 py-6">
        <span className="chip chip-warn">Before you train today</span>
        <h1 className="h-display mt-3 text-3xl">Let&apos;s check with your physio or surgeon first</h1>
        <div className="mt-3">
          <AudioPlay clips={stopClips} transcript={transcriptFor(stopClips)} label="Listen to this message" />
        </div>
        <div className="card mt-4">
          <p className="text-base leading-relaxed text-ink">
            You mentioned <b>{redFlag.matched.join(", ")}</b>. That&apos;s worth getting looked at before your next session, so
            we&apos;ve paused today&apos;s exercises.
          </p>
          <p className="mt-3 text-base leading-relaxed text-ink">
            Please <b>call your physio or surgeon today</b> and tell them what you told us. Most of the time it&apos;s a quick
            conversation.
          </p>
          <p className="eyebrow mt-5 text-mute">Your care team</p>
          <p className="mt-1 text-sm text-ink">{patient.profile.physio.name}</p>
          <p className="text-sm text-ink">
            {patient.profile.surgeon.name} · {patient.profile.surgeon.hospital}
          </p>
        </div>
        <p className="mt-4 rounded-2xl bg-amber-50 p-4 text-sm leading-relaxed text-amber-900">
          If you have chest pain or trouble breathing, don&apos;t wait: go to the nearest emergency department or call <b>108</b>.
        </p>
        <button onClick={() => setRedFlag(null)} className="btn btn-secondary mt-5 w-full">
          I typed this by mistake, go back
        </button>
        <p className="note mt-3 text-center">This is a safety check, not a diagnosis.</p>
      </main>
    );
  }

  return (
    <main className="mx-auto w-full max-w-md flex-1 px-4 py-6">
      <div className="flex items-center justify-between">
        <Link href={`/${q}`} className="backlink">← Home</Link>
        <Link href={`/audit${q}`} className="backlink">📹 Squat form check</Link>
      </div>
      <p className="eyebrow mt-2 text-mute">DAILY CHECK-IN</p>
      <h1 className="h-display mt-1 text-3xl">How&apos;s the knee today?</h1>
      <p className="mt-2 text-sm text-mute">Type or say it the way you&apos;d tell your physio, in English or Hinglish.</p>

      {notes?.usable && (
        <p className="mt-3 flex flex-wrap items-center gap-2">
          <span className="chip chip-ink">Physio&apos;s advice applied ({base.changes.length} changes)</span>
          <Link href={`/notes${q}`} className="link text-sm">Edit</Link>
        </p>
      )}

      {maxSev !== null && (
        <p className={`chip mt-3 ${["chip-good", "chip-mild", "chip-warn", "chip-bad"][Math.min(3, Math.max(0, maxSev))]}`}>
          {["Form check: looked good","Form check: mild issue seen (1/3)","Form check: moderate issue seen (2/3)","Form check: marked issue seen (3/3)"][Math.min(3, Math.max(0, maxSev))]}
        </p>
      )}

      <textarea
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setPlan(null); // editing the check-in re-opens the button
          reqId.current++;
        }}
        rows={3}
        placeholder={EXAMPLE}
        className="field mt-4"
      />
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <VoiceInput
          onText={(t) => {
            // The transcript lands in the box so the patient can read and fix it before submitting.
            setText((prev) => (prev.trim() ? `${prev.trim()} ${t}` : t));
            setPlan(null);
            reqId.current++;
          }}
        />
        {!text && (
          <>
            <button onClick={() => { setText(EXAMPLE); setPlan(null); reqId.current++; }} className="link inline-flex min-h-11 items-center px-1 py-3 text-sm">
              Use example
            </button>
            <AudioPlay clips={["ci-06"]} transcript={EXAMPLE} label="Listen to the example" />
          </>
        )}
      </div>

      <p className={`mt-5 text-sm font-semibold ${needSwelling ? "text-red-700" : "text-ink"}`}>
        Swelling compared to yesterday{needSwelling ? " (please pick one)" : ""}
      </p>
      <div className="mt-2 grid grid-cols-3 gap-2">
        {(["less", "same", "more"] as Swelling[]).map((s) => (
          <button
            key={s}
            onClick={() => {
              setSwelling(s);
              setNeedSwelling(false);
              setPlan(null);
              reqId.current++;
            }}
            className={`btn capitalize ${swelling === s ? "btn-primary" : "btn-quiet"}`}
          >
            {s}
          </button>
        ))}
      </div>

      {!isSample && (
        <>
          <p className="mt-5 text-sm font-semibold text-ink">
            Yesterday&apos;s training effort, compared to the day before
          </p>
          <div className="mt-2 grid grid-cols-3 gap-2">
            {(["less", "same", "more"] as LoadAnswer[]).map((l) => (
              <button
                key={l}
                onClick={() => {
                  setLoad(l);
                  setPlan(null);
                  reqId.current++;
                }}
                className={`btn capitalize ${load === l ? "btn-primary" : "btn-quiet"}`}
              >
                {l}
              </button>
            ))}
          </div>
        </>
      )}

      {!plan && (
        <button
          onClick={submit}
          disabled={!text.trim()}
          className="btn btn-primary mt-6 w-full"
        >
          Get today&apos;s plan
        </button>
      )}

      {plan && (
        <section ref={planRef} className="card mt-6">
          <p
            className={`chip ${plan.decision === "deload" ? "chip-warn" : "chip-good"}`}
          >
            {plan.decision === "deload" ? "Lighter day today" : "Go ahead with your plan"}
          </p>
          <div className="mt-3">
            <AudioPlay clips={planClips} transcript={transcriptFor(planClips)} label="Listen to today's summary" />
          </div>

          <div className="mt-3 min-h-[3rem] text-base leading-relaxed text-ink">
            {explaining ? <span className="text-sm text-mute">Writing your note…</span> : plan.explanation}
          </div>

          <h3 className="eyebrow mt-5 text-mute">Why (fixed safety rule)</h3>
          <ul className="mt-2 list-disc pl-5 text-sm text-ink">
            {plan.reasons.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>

          {base.changes.length > 0 && (
            <>
              <h3 className="eyebrow mt-5 text-mute">From your physio</h3>
              <ul className="mt-1 divide-y divide-paper">
                {base.changes.map((c, n) => (
                  <li key={n} className="py-2 text-sm">
                    <span className="text-ink">{c.text}</span>
                    <p className="italic text-mute">&ldquo;{c.quote}&rdquo;</p>
                  </li>
                ))}
              </ul>
            </>
          )}

          <h3 className="eyebrow mt-5 text-mute">Today</h3>
          {plan.exercises.length === 0 ? (
            <>
              <p className="h-display mt-2 text-2xl">Rest day today</p>
              <p className="mt-2 text-sm leading-relaxed text-mute">
                Nothing on the plan — a short walk and icing are plenty. Mention anything new to your physio.
              </p>
            </>
          ) : (
            <>
              <ul className="mt-1 divide-y divide-paper">
                {plan.exercises.map((e) => (
                  <li key={e.id} className="flex items-start justify-between gap-3 py-2 text-sm">
                    <span className="min-w-0 text-ink">✓ {e.name}</span>
                    <span className="min-w-0 max-w-[55%] text-right text-mute">{e.dose}</span>
                  </li>
                ))}
                {plan.removed.map((e) => (
                  <li key={e.id} className="flex justify-between py-2 text-sm text-mute line-through">
                    <span>{e.name}</span>
                    <span>{e.dose}</span>
                  </li>
                ))}
              </ul>
              <div className="mt-4">
                <QuickPlan key={plan.decision} exercises={plan.exercises} />
              </div>
            </>
          )}
          <Cautions isSample={isSample} cautions={cautions} />
          <p className="note mt-4">
            Observations to discuss with your physio or surgeon. Not a diagnosis or a prescription.
          </p>
        </section>
      )}
    </main>
  );
}

// Deterministic fallback if the model is slow or down. The plan itself never depends on the model.
function fallbackExplanation(p: DailyPlan) {
  return p.decision === "deload"
    ? "Today is a lighter day because of the reasons below. Do the exercises listed and mention it to your physio."
    : "Go ahead with today's plan as written. Mention any new pain or swelling to your physio.";
}
