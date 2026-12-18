// Static audio: pure mapping from rule/pose outputs to committed MP3 ids.
// The app only plays files in public/audio/ (rendered once, offline, via
// scripts/generate-audio.ts). There is no runtime text-to-speech anywhere.
import { RED_FLAG_LABELS } from "./rules.ts";

export type AudioLang = "en" | "hi";

export function audioUrl(id: string): string {
  return `/audio/${id}.mp3`;
}

// Plan explanation clips: the deterministic fallback text, never model output.
export function planClip(decision: "proceed" | "deload", lang: AudioLang = "en"): string {
  return decision === "deload" ? `pl-03-${lang}` : `pl-04-${lang}`;
}

// Rest-day clips, played as a short playlist (heading, then body).
export function restPlaylist(lang: AudioLang = "en"): string[] {
  return [`pl-05-${lang}`, `pl-06-${lang}`];
}

// Safety-stop playlist: heading + "you mentioned X" + why + call-to-action +
// emergency note + disclaimer. Unknown labels are skipped, never spoken wrong.
const SAFETY_FLAG_IDS = ["sf-03a", "sf-03b", "sf-03c", "sf-03d", "sf-03e", "sf-03f", "sf-03g", "sf-03h"];

export function safetyPlaylist(matched: string[], lang: AudioLang = "en"): string[] {
  const flags = matched
    .map((m) => SAFETY_FLAG_IDS[RED_FLAG_LABELS.indexOf(m)])
    .filter((id): id is string => typeof id === "string")
    .map((id) => `${id}-${lang}`);
  return [
    `sf-02-${lang}`,
    `sf-03-lead-${lang}`,
    ...flags,
    `sf-03-tail-${lang}`,
    `sf-04-${lang}`,
    `sf-05-${lang}`,
    `sf-06-${lang}`,
  ];
}

// Live-coach cues: the exact strings from lib/pose.ts assess()/framing(), plus the
// live page's start message. Anything else returns null (caller keeps speechSynthesis).
const CUE_CLIPS: Record<string, string> = {
  "Step into the frame": "lc-01",
  "Step back so I can see your whole body": "lc-02",
  "Come a little closer": "lc-03",
  "Face the camera straight on": "lc-04",
  "Push your left knee out over your toes": "lc-05",
  "Push your right knee out over your toes": "lc-06",
  "Keep your weight even on both feet": "lc-07",
  "Good. Hold, then stand up slowly": "lc-08",
  "Ready. Squat down slowly": "lc-09",
  "Nice and slow, knees over toes": "lc-10",
  "Stand 2–3 m back, whole body in view": "lc-11",
};

export function knownCues(): string[] {
  return Object.keys(CUE_CLIPS);
}

export function cueClip(cue: string, lang: AudioLang = "en"): string | null {
  const base = CUE_CLIPS[cue];
  return base ? `${base}-${lang}` : null;
}
