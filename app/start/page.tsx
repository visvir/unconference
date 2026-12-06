"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore } from "react";
import { isDemo } from "@/lib/flow";
import {
  createProfile, loadActiveIdSnapshot, loadProfilesSnapshot, profileProblems,
  refreshProfileSnapshots, saveProfile, setActiveProfileId, weeksPostOp,
  type ProfileInput, type UserProfile,
} from "@/lib/profiles";
import type { Graft } from "@/lib/types";

const noop = () => () => {};
const NO_PROFILES: UserProfile[] = [];

const GRAFTS: { id: Graft; label: string }[] = [
  { id: "hamstring", label: "Hamstring" },
  { id: "patellar", label: "Patellar tendon" },
  { id: "quadriceps", label: "Quadriceps" },
  { id: "allograft", label: "Allograft (donor)" },
];

const EMPTY: ProfileInput = {
  name: "",
  surgeryDate: "",
  surgicalLeg: "right",
  graft: "hamstring",
  meniscusRepair: false,
  surgeonName: "",
  physioName: "",
};

export default function StartPage() {
  const router = useRouter();
  const demo = useSyncExternalStore(() => () => {}, isDemo, () => false);
  const q = demo ? "?demo=1" : "";
  // No max= on the date input: rendering today's date would break static
  // prerender, and profileProblems already rejects future dates on submit.

  const existing = useSyncExternalStore(noop, loadProfilesSnapshot, () => NO_PROFILES);
  const activeId = useSyncExternalStore(noop, loadActiveIdSnapshot, () => null);
  const [form, setForm] = useState<ProfileInput>(EMPTY);
  const [problems, setProblems] = useState<string[]>([]);
  const [saveFailed, setSaveFailed] = useState(false);

  function switchTo(id: string | null) {
    const store = typeof localStorage === "undefined" ? null : localStorage;
    setActiveProfileId(store, id);
    refreshProfileSnapshots(store);
    router.push(`/${q}`);
  }

  function submit() {
    const found = profileProblems(form);
    setProblems(found);
    if (found.length > 0) return;
    const store = typeof localStorage === "undefined" ? null : localStorage;
    const p = createProfile(form);
    if (!saveProfile(store, p) || !setActiveProfileId(store, p.id)) {
      setSaveFailed(true);
      return;
    }
    refreshProfileSnapshots(store);
    router.push(`/${q}`);
  }

  const set = <K extends keyof ProfileInput>(k: K, v: ProfileInput[K]) => {
    setForm((f) => ({ ...f, [k]: v }));
    setProblems([]);
    setSaveFailed(false);
  };

  return (
    <main className="mx-auto w-full max-w-md flex-1 px-4 py-6">
      <Link href={`/${q}`} className="backlink">← Home</Link>
      <p className="eyebrow mt-2 text-mute">YOUR DETAILS</p>
      <h1 className="h-display mt-1 text-3xl">Make it yours</h1>
      <p className="mt-2 text-sm text-mute">
        Saved only in this browser, on this device. Nothing is uploaded anywhere.
      </p>

      {existing.length > 0 && (
        <section className="card mt-4">
          <h2 className="eyebrow text-mute">Continue as</h2>
          <ul className="mt-2 space-y-2">
            {existing.map((p) => (
              <li key={p.id}>
                <button
                  onClick={() => switchTo(p.id)}
                  className={`btn w-full ${p.id === activeId ? "btn-primary" : "btn-quiet"}`}
                >
                  {p.name} · week {weeksPostOp(p.surgeryDate)}
                  {p.id === activeId ? " (current)" : ""}
                </button>
              </li>
            ))}
          </ul>
          <button onClick={() => switchTo(null)} className="link mt-3 text-sm">
            Or view the sample recovery instead
          </button>
        </section>
      )}

      <section className="card mt-4">
        <h2 className="eyebrow text-mute">{existing.length > 0 ? "Or add someone new" : "About your surgery"}</h2>

        <label className="mt-3 block text-sm font-semibold text-ink">
          Your name
          <input
            value={form.name}
            onChange={(e) => set("name", e.target.value)}
            placeholder="e.g. Meera"
            autoComplete="given-name"
            className="field mt-1"
          />
        </label>

        <label className="mt-3 block text-sm font-semibold text-ink">
          Surgery date
          <input
            type="date"
            value={form.surgeryDate}
            onChange={(e) => set("surgeryDate", e.target.value)}
            className="field mt-1"
          />
        </label>

        <p className="mt-4 text-sm font-semibold text-ink">Operated leg</p>
        <div className="mt-2 grid grid-cols-2 gap-2">
          {(["left", "right"] as const).map((leg) => (
            <button
              key={leg}
              onClick={() => set("surgicalLeg", leg)}
              className={`btn capitalize ${form.surgicalLeg === leg ? "btn-primary" : "btn-quiet"}`}
            >
              {leg}
            </button>
          ))}
        </div>

        <label className="mt-4 block text-sm font-semibold text-ink">
          Graft type
          <select value={form.graft} onChange={(e) => set("graft", e.target.value as Graft)} className="field mt-1">
            {GRAFTS.map((g) => (
              <option key={g.id} value={g.id}>{g.label}</option>
            ))}
          </select>
        </label>

        <p className="mt-4 text-sm font-semibold text-ink">Meniscus repair as well?</p>
        <div className="mt-2 grid grid-cols-2 gap-2">
          {([false, true] as const).map((v) => (
            <button
              key={String(v)}
              onClick={() => set("meniscusRepair", v)}
              className={`btn ${form.meniscusRepair === v ? "btn-primary" : "btn-quiet"}`}
            >
              {v ? "Yes" : "No"}
            </button>
          ))}
        </div>

        <label className="mt-4 block text-sm font-semibold text-ink">
          Surgeon <span className="font-normal text-mute">(optional)</span>
          <input
            value={form.surgeonName}
            onChange={(e) => set("surgeonName", e.target.value)}
            placeholder="e.g. Dr. Rao"
            autoComplete="off"
            className="field mt-1"
          />
        </label>

        <label className="mt-3 block text-sm font-semibold text-ink">
          Physio <span className="font-normal text-mute">(optional)</span>
          <input
            value={form.physioName}
            onChange={(e) => set("physioName", e.target.value)}
            placeholder="e.g. Rohan"
            autoComplete="off"
            className="field mt-1"
          />
        </label>

        {problems.length > 0 && (
          <ul className="mt-4 rounded-2xl bg-red-50 px-4 py-3 text-sm text-red-800">
            {problems.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        )}
        {saveFailed && (
          <p className="mt-4 rounded-2xl bg-red-50 px-4 py-3 text-sm text-red-800">
            This browser refused to save. Check private mode or storage settings and try again.
          </p>
        )}

        <button onClick={submit} className="btn btn-primary mt-5 w-full">
          Save and start →
        </button>
      </section>

      {existing.length === 0 && (
        <Link href={`/${q}`} className="link mt-4 block py-2 text-center text-sm">
          Just exploring? View the sample recovery
        </Link>
      )}
    </main>
  );
}
