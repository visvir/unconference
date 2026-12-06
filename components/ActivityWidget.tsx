"use client";

import { useState, useSyncExternalStore } from "react";
import { activity, activityInsight } from "@/lib/activity";
import ActivityLive from "@/components/ActivityLive";
import type { StorageLike } from "@/lib/profiles";
import {
  clearWearableImport, loadWearableImport, MAX_APPLE_EXPORT_BYTES,
  parseAppleExport, saveWearableImport, type WearableImport,
} from "@/lib/wearables";

const fmt = (n: number) => n.toLocaleString("en-IN");

const weekdayInitial = (isoDay: string) =>
  new Date(`${isoDay}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "short" })[0] ?? "?";

const shortDate = (isoTimestamp: string) => {
  const d = new Date(isoTimestamp);
  return Number.isNaN(d.getTime())
    ? isoTimestamp
    : d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
};

// Sample wearable data, shown quietly. The wearable owns general activity; this app owns the knee.
// An Apple Health export (export.xml) imported below replaces the steps with real ones; everything
// else stays sample, and removing the import restores the sample view exactly.
// Snapshot cache for useSyncExternalStore (same convention as lib/profiles.ts:
// storage survives reloads; same-tab writes refresh explicitly). Server snapshot
// is null, so SSR renders the sample view exactly as before.
let cachedImport: WearableImport | null | undefined;
const importListeners = new Set<() => void>();

function browserStore(): StorageLike {
  return typeof localStorage === "undefined" ? null : localStorage;
}

function getImportSnapshot(): WearableImport | null {
  if (cachedImport === undefined) cachedImport = loadWearableImport(browserStore());
  return cachedImport;
}

function subscribeImport(cb: () => void): () => void {
  importListeners.add(cb);
  const onStorage = () => {
    cachedImport = loadWearableImport(browserStore());
    cb();
  };
  if (typeof window !== "undefined") window.addEventListener("storage", onStorage);
  return () => {
    importListeners.delete(cb);
    if (typeof window !== "undefined") window.removeEventListener("storage", onStorage);
  };
}

function refreshImportSnapshot(): void {
  cachedImport = loadWearableImport(browserStore());
  importListeners.forEach((cb) => cb());
}

export default function ActivityWidget() {
  const imported = useSyncExternalStore(subscribeImport, getImportSnapshot, () => null);
  const [problem, setProblem] = useState<string | null>(null);

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > MAX_APPLE_EXPORT_BYTES) {
      setProblem("That export is over 50 MB, which is too big to read here. Try a smaller date range.");
      return;
    }
    let text: string;
    try {
      text = await file.text();
    } catch {
      setProblem("Couldn't read that file. Make sure it is an Apple Health export (export.xml).");
      return;
    }
    const parsed = parseAppleExport(text);
    if (!parsed.ok) {
      setProblem(parsed.error);
      return;
    }
    setProblem(null);
    saveWearableImport(browserStore(), parsed.import);
    refreshImportSnapshot();
  };

  const removeImport = () => {
    clearWearableImport(browserStore());
    refreshImportSnapshot();
    setProblem(null);
  };

  const a = activity;
  // In imported mode the fixed activity rule runs on the real previous day; the goal stays the sample one.
  const effective = imported && imported.days.length > 0
    ? {
        ...a,
        yesterday: {
          ...a.yesterday,
          steps: imported.days.length > 1
            ? imported.days[imported.days.length - 2].steps
            : imported.days[imported.days.length - 1].steps,
        },
      }
    : a;
  const insight = activityInsight(effective);

  const bars = imported && imported.days.length > 0
    ? imported.days.slice(-7).map((d) => ({ day: weekdayInitial(d.date), steps: d.steps, full: d.date }))
    : a.week.map((d) => ({ day: d.day, steps: d.steps, full: d.day }));
  const max = imported ? Math.max(...bars.map((d) => d.steps)) : Math.max(...a.week.map((d) => d.steps), a.stepsGoal);
  const last = bars.length - 1;
  const latestSteps = imported && imported.days.length > 0 ? imported.days[imported.days.length - 1] : null;

  const stats: { label: string; value: string; unit?: string; sub?: string }[] = [
    latestSteps
      ? { label: "Steps", value: fmt(latestSteps.steps), sub: latestSteps.date }
      : { label: "Steps", value: fmt(a.today.steps), sub: `/ ${fmt(a.stepsGoal)}` },
    { label: "Active", value: String(a.today.activeMinutes), unit: "min" },
    { label: "Rest HR", value: String(a.today.restingHr), unit: "bpm" },
    { label: "Sleep", value: String(a.today.sleepHours), unit: "h" },
  ];

  return (
    <section className="card mt-6 !p-4" aria-label={imported ? "Activity from your wearable (imported data)" : "Activity from your wearable (sample data)"}>
      <div className="flex items-center justify-between gap-2">
        <h2 className="eyebrow text-mute">Activity</h2>
        {imported
          ? <span className="chip bg-white text-ink shadow-[inset_0_0_0_1.5px_rgb(15_17_21/0.25)]">Apple Health · Imported {shortDate(imported.importDate)}</span>
          : <span className="chip bg-white text-ink shadow-[inset_0_0_0_1.5px_rgb(15_17_21/0.25)]">{a.source} · Sample data</span>}
      </div>
      <div className="mt-3 grid grid-cols-4 gap-2">
        {stats.map((s) => (
          <div key={s.label} className="min-w-0">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-mute">{s.label}</p>
            <p className="stat-num mt-1 text-xl">{s.value}</p>
            <p className="mt-0.5 text-[10px] text-mute">{s.sub ?? s.unit}</p>
          </div>
        ))}
      </div>
      <div className="mt-3 flex h-10 items-end gap-1.5">
        {bars.map((d, i) => {
          const isToday = i === last;
          const flagged = i === last - 1 && insight.tone === "watch";
          const color = isToday ? "bg-ink" : flagged ? "bg-coral" : "bg-ink/20";
          return (
            <div
              key={`${d.full}-${i}`}
              role="img"
              aria-label={`${d.full} ${fmt(d.steps)} steps`}
              className={`flex-1 rounded-sm ${color}`}
              style={{ height: `${Math.max(8, Math.round((d.steps / max) * 100))}%` }}
            />
          );
        })}
      </div>
      <div className="mt-1 flex gap-1.5" aria-hidden="true">
        {bars.map((d, i) => (
          <span key={`${d.full}-${i}`} className="flex-1 text-center text-[10px] font-semibold text-mute">{d.day[0]}</span>
        ))}
      </div>
      <p className={`mt-2 text-xs leading-snug ${insight.tone === "watch" ? "text-ink" : "text-mute"}`}>
        {insight.tone === "watch" && <span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-amber-500 align-middle" aria-hidden="true" />}
        {insight.text}
      </p>
      <p className="note mt-1.5">Your wearable tracks general activity. ACL Co-pilot focuses on the knee.</p>
      <div className="mt-3 border-t border-black/5 pt-3">
        <label className="btn btn-quiet cursor-pointer">
          Import Apple Health export
          <input
            type="file"
            accept=".xml"
            className="hidden"
            onChange={(e) => { void onFile(e.target.files?.[0]); e.target.value = ""; }}
          />
        </label>
        {imported && (
          <button type="button" onClick={removeImport} className="link ml-3 text-xs">Remove import</button>
        )}
        {problem
          ? <p className="note mt-1.5">{problem}</p>
          : <p className="note mt-1.5">Takes your Health app&apos;s export.xml. The file never leaves this browser.</p>}
      </div>
      <ActivityLive />
    </section>
  );
}
