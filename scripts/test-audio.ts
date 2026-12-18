// Tests for static audio: clip mappings (lib/audio.ts), generator helpers
// (scripts/audio-lib.ts) and manifest consistency. No network. Run via `npm test`.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { audioUrl, cueClip, knownCues, planClip, restPlaylist, safetyPlaylist } from "../lib/audio.ts";
import { AUDIO_TRANSCRIPTS, transcriptFor } from "../lib/audio-clips.ts";
import { RED_FLAG_LABELS, checkRedFlags } from "../lib/rules.ts";
import {
  itemKey, parseCharCount, planRun, validateInput, withinBudget,
  type AudioInput,
} from "./audio-lib.ts";

let failed = 0;
const ok = (cond: boolean, name: string, detail = "") => {
  console.log(`${cond ? "✔" : "✘"} ${name}${!cond && detail ? ` — ${detail}` : ""}`);
  if (!cond) failed++;
};
const file = (rel: string) => readFileSync(new URL(rel, import.meta.url), "utf8");

const input = JSON.parse(file("../data/audio/input.json")) as AudioInput;
const textOf = (id: string) => input.items.find((i) => i.id === id)?.text;

console.log("# mappings");
ok(audioUrl("lc-01-en") === "/audio/lc-01-en.mp3", "audioUrl shapes clip paths");
ok(planClip("deload") === "pl-03-en", "deload plays the lighter-day clip");
ok(planClip("proceed") === "pl-04-en", "proceed plays the go-ahead clip");
ok(planClip("deload", "hi") === "pl-03-hi" && planClip("proceed", "hi") === "pl-04-hi", "plan clips honour lang");
ok(restPlaylist().join() === "pl-05-en,pl-06-en", "rest day pairs heading + body");
ok(restPlaylist("hi").join() === "pl-05-hi,pl-06-hi", "rest playlist honours lang");

ok(RED_FLAG_LABELS.length === 8, "8 red-flag labels", RED_FLAG_LABELS.join(" | "));
const one = safetyPlaylist(["fever or chills"]);
ok(
  one.join() === "sf-02-en,sf-03-lead-en,sf-03c-en,sf-03-tail-en,sf-04-en,sf-05-en,sf-06-en",
  "safety playlist slots the matched flag in order",
  one.join(),
);
const multi = safetyPlaylist(["fever or chills", "knee locking"], "hi");
ok(multi.includes("sf-03c-hi") && multi.includes("sf-03f-hi"), "safety playlist keeps every matched flag");
const unknown = safetyPlaylist(["not a real flag"]);
ok(
  unknown.length === 6 && !unknown.some((id) => /^sf-03[a-h]-/.test(id)),
  "unknown flags are skipped, never spoken wrong",
  unknown.join(),
);
ok(
  transcriptFor(["sf-02-en", "sf-06-en"]) === `${AUDIO_TRANSCRIPTS["sf-02-en"]} ${AUDIO_TRANSCRIPTS["sf-06-en"]}`,
  "transcriptFor joins wired transcripts",
);

ok(knownCues().length === 11, "11 known live cues", String(knownCues().length));
ok(cueClip("Push your right knee out over your toes") === "lc-06-en", "operated-right valgus cue maps");
ok(cueClip("Push your left knee out over your toes") === "lc-05-en", "operated-left valgus cue maps");
ok(cueClip("Nice and slow, knees over toes", "hi") === "lc-10-hi", "cue clips honour lang");
ok(cueClip("Stand 2–3 m back, whole body in view") === "lc-11-en", "start message maps (en-dash)");
ok(cueClip("something else") === null, "unknown cue returns null (caller keeps speechSynthesis)");
// Every cue literal in the pose/live sources must map: update lib/audio.ts when adding cues.
const found = new Set<string>();
for (const src of [file("../lib/pose.ts"), file("../app/live/page.tsx")]) {
  for (const m of src.matchAll(/cue: "([^"]+)"/g)) found.add(m[1]);
}
const unmapped = [...found].filter((c) => cueClip(c) === null);
ok(found.size === 9, "9 cue literals in pose/live sources", [...found].join(" | "));
ok(unmapped.length === 0, "every cue literal maps to a clip", unmapped.join(" | "));

// Every red-flag label must reach a spoken flag clip through real rule matches.
const probes: [string, string][] = [
  ["chest pain", "chest pain or breathlessness"],
  ["calf pain", "calf pain or swelling"],
  ["bukhar hai", "fever or chills"],
  ["knee is red and hot", "red, hot knee (possible infection)"],
  ["wound discharge", "wound redness, discharge or opening"],
  ["knee locked", "knee locking"],
  ["my knee gave way", "knee giving way"],
  ["can't put weight on it", "can't put weight on the leg"],
];
const badProbe = probes.filter(([text, label]) => {
  const matched = checkRedFlags(text).matched;
  if (!matched.includes(label)) return true;
  return !safetyPlaylist(matched).some((id) => /^sf-03[a-h]-en$/.test(id));
});
ok(badProbe.length === 0, "every red-flag label reaches a spoken flag clip", JSON.stringify(badProbe));

console.log("\n# generator helpers");
const item = { id: "x-en", text: "Hello." };
ok(itemKey(item, "v", "m", "f") === itemKey(item, "v", "m", "f"), "item key is stable");
ok(itemKey(item, "v", "m", "f") !== itemKey({ ...item, text: "Hi." }, "v", "m", "f"), "item key changes with text");
ok(itemKey(item, "v2", "m", "f") !== itemKey(item, "v", "m", "f"), "item key changes with voice");
const good: AudioInput = { voice_id: "v", model_id: "m", output_format: "f", max_chars: 100, items: [item] };
ok(validateInput(good).ok, "valid input passes");
ok(!validateInput({ ...good, items: [item, item] }).ok, "duplicate ids fail");
ok(!validateInput({ ...good, items: [{ id: "Bad_ID", text: "x" }] }).ok, "bad id shape fails");
ok(!validateInput({ ...good, items: [{ id: "a", text: "  " }] }).ok, "empty text fails");
ok(!validateInput({ ...good, items: [{ id: "a", text: "x".repeat(1501) }] }).ok, "overlong text fails");
ok(!validateInput({ ...good, max_chars: 0 }).ok, "non-positive budget fails");
const key = itemKey(item, "v", "m", "f");
const man = { items: [{ id: "x-en", key, chars: 6 }], spent_chars: 6 };
ok(planRun(good, man, new Set(["x-en.mp3"]), false).skip.join() === "x-en", "matching key + file skips");
ok(planRun(good, man, new Set(), false).generate.length === 1, "missing file regenerates");
ok(
  planRun(good, { items: [{ id: "x-en", key: "stale", chars: 6 }], spent_chars: 6 }, new Set(["x-en.mp3"]), false)
    .generate.length === 1,
  "changed text regenerates",
);
ok(planRun(good, man, new Set(["x-en.mp3"]), true).generate.length === 1, "--force regenerates all");
ok(parseCharCount("184", 6) === 184, "billed chars come from the header");
ok(parseCharCount("garbage", 6) === 6, "bad header falls back to text length");
ok(parseCharCount(null, 6) === 6, "missing header falls back to text length");
ok(withinBudget(90, 10, 100) && !withinBudget(91, 10, 100), "budget aborts before the call that overruns");

console.log("\n# manifest consistency");
const v = validateInput(input);
ok(v.ok, "data/audio/input.json validates", v.errors.join("; "));
ok(input.items.length === 123, "123 clips in the manifest", String(input.items.length));
const wired = new Set<string>([
  planClip("proceed"), planClip("deload"), planClip("proceed", "hi"), planClip("deload", "hi"),
  ...restPlaylist(), ...restPlaylist("hi"),
  ...safetyPlaylist(RED_FLAG_LABELS), ...safetyPlaylist(RED_FLAG_LABELS, "hi"),
  ...knownCues().map((c) => cueClip(c) as string), ...knownCues().map((c) => cueClip(c, "hi") as string),
  "lc-12-en", "lc-12-hi", "ci-06",
]);
const missingWired = [...wired].filter((id) => !textOf(id));
ok(missingWired.length === 0, "every wired clip id exists in the manifest", missingWired.join(","));
const drift = Object.entries(AUDIO_TRANSCRIPTS).filter(([id, t]) => textOf(id) !== t);
ok(drift.length === 0, "UI transcripts match the manifest", drift.map(([id]) => id).join(","));
const total = input.items.reduce((n, i) => n + i.text.length, 0);
ok(total <= input.max_chars, `manifest total ${total} chars fits max_chars`, `max ${input.max_chars}`);
ok(total <= 11000, "manifest uses a fraction of the 130k credits", `${total} chars`);

console.log("\n# zero runtime TTS");
const hits: string[] = [];
const walk = (dir: URL) => {
  for (const e of readdirSync(dir)) {
    if (statSync(new URL(e, dir)).isDirectory()) {
      walk(new URL(`${e}/`, dir));
      continue;
    }
    if (!/\.(ts|tsx|js|jsx)$/.test(e)) continue;
    if (/elevenlabs|api\.elevenlabs\.io/i.test(readFileSync(new URL(e, dir), "utf8"))) {
      hits.push(new URL(e, dir).pathname);
    }
  }
};
for (const d of ["../app/", "../components/", "../lib/"]) walk(new URL(d, import.meta.url));
ok(hits.length === 0, "no ElevenLabs reference in runtime code", hits.join(","));

if (failed > 0) process.exit(1);
console.log("audio: all checks passed");
