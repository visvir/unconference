// English transcripts for the clips wired into the UI (shown beside each Listen
// button). The TTS source of truth is data/audio/input.json; scripts/test-audio.ts
// fails if these drift from it.
export const AUDIO_TRANSCRIPTS: Record<string, string> = {
  "lc-01-en": "Step into the frame.",
  "lc-02-en": "Step back so I can see your whole body.",
  "lc-03-en": "Come a little closer.",
  "lc-04-en": "Face the camera straight on.",
  "lc-05-en": "Push your left knee out over your toes.",
  "lc-06-en": "Push your right knee out over your toes.",
  "lc-07-en": "Keep your weight even on both feet.",
  "lc-08-en": "Good. Hold, then stand up slowly.",
  "lc-09-en": "Ready. Squat down slowly.",
  "lc-10-en": "Nice and slow, knees over toes.",
  "lc-11-en": "Stand 2 to 3 metres back, whole body in view.",
  "lc-12-en":
    "Prop your phone or laptop up, stand 2 to 3 metres back facing the camera, and squat slowly. " +
    "You get a cue on every rep. Nothing is recorded or uploaded.",
  "sf-02-en": "Let's check with your physio or surgeon first.",
  "sf-03-lead-en": "You mentioned",
  "sf-03a-en": "chest pain or breathlessness.",
  "sf-03b-en": "calf pain or swelling.",
  "sf-03c-en": "fever or chills.",
  "sf-03d-en": "red, hot knee, possible infection.",
  "sf-03e-en": "wound redness, discharge or opening.",
  "sf-03f-en": "knee locking.",
  "sf-03g-en": "knee giving way.",
  "sf-03h-en": "can't put weight on the leg.",
  "sf-03-tail-en":
    "That's worth getting looked at before your next session, so we've paused today's exercises.",
  "sf-04-en":
    "Please call your physio or surgeon today and tell them what you told us. " +
    "Most of the time it's a quick conversation.",
  "sf-05-en":
    "If you have chest pain or trouble breathing, don't wait: go to the nearest emergency " +
    "department or call 1 0 8.",
  "sf-06-en": "This is a safety check, not a diagnosis.",
  "pl-03-en":
    "Today is a lighter day because of the reasons below. Do the exercises listed and mention it to your physio.",
  "pl-04-en":
    "Go ahead with today's plan as written. Mention any new pain or swelling to your physio.",
  "pl-05-en": "Rest day today.",
  "pl-06-en":
    "Nothing on the plan. A short walk and icing are plenty. Mention anything new to your physio.",
  "ci-06": "Kal squats badhaye the, aaj knee thoda swollen aur stairs pe khichav.",
};

export function transcriptFor(ids: string[]): string {
  return ids.map((id) => AUDIO_TRANSCRIPTS[id] ?? id).join(" ");
}
