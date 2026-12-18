// Pure helpers for scripts/generate-audio.ts (the one-time ElevenLabs render).
// No network and no fs here, so scripts/test-audio.ts covers them directly.
export type AudioItem = { id: string; text: string };
export type AudioInput = {
  voice_id: string;
  model_id: string;
  output_format: string;
  max_chars: number;
  items: AudioItem[];
};
export type ManifestEntry = { id: string; key: string; chars: number };
export type Manifest = { items: ManifestEntry[]; spent_chars: number };

export function sha(s: string): string {
  // FNV-1a 64-bit, hex. Dependency-free and stable across runs.
  let h1 = 0xcbf29ce4;
  let h2 = 0xcbf29ce4;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193);
    h2 = Math.imul(h2 ^ (c + i + 1), 0x01000193);
  }
  return (h2 >>> 0).toString(16).padStart(8, "0") + (h1 >>> 0).toString(16).padStart(8, "0");
}

// Identity of one render: same key + committed file means "skip, already done".
export function itemKey(item: AudioItem, voice: string, model: string, format: string): string {
  return sha(`${voice}\n${model}\n${format}\n${item.id}\n${item.text}`);
}

export function validateInput(json: unknown): { ok: boolean; errors: string[] } {
  const errors: string[] = [];
  const j = json as Partial<AudioInput>;
  if (!j || typeof j !== "object") return { ok: false, errors: ["input must be an object"] };
  for (const k of ["voice_id", "model_id", "output_format"] as const) {
    if (typeof j[k] !== "string" || !j[k].trim()) errors.push(`${k} must be a non-empty string`);
  }
  if (!Number.isInteger(j.max_chars) || (j.max_chars as number) <= 0) {
    errors.push("max_chars must be a positive integer");
  }
  if (!Array.isArray(j.items) || j.items.length === 0) {
    errors.push("items must be a non-empty array");
    return { ok: errors.length === 0, errors };
  }
  const seen = new Set<string>();
  j.items.forEach((it, n) => {
    const where = `items[${n}]`;
    if (!it || typeof it !== "object") {
      errors.push(`${where} must be an object`);
      return;
    }
    if (typeof it.id !== "string" || !/^[a-z0-9-]+$/.test(it.id)) {
      errors.push(`${where}.id must match [a-z0-9-]+`);
    } else if (seen.has(it.id)) {
      errors.push(`duplicate id "${it.id}"`);
    } else {
      seen.add(it.id);
    }
    if (typeof it.text !== "string" || !it.text.trim()) {
      errors.push(`${where}.text must be non-empty`);
    } else if (it.text.length > 1500) {
      errors.push(`${where}.text exceeds 1500 chars (split the clip)`);
    }
  });
  return { ok: errors.length === 0, errors };
}

export function planRun(
  input: AudioInput,
  manifest: Manifest | null,
  files: Set<string>,
  force: boolean,
): { generate: AudioItem[]; skip: string[] } {
  const generate: AudioItem[] = [];
  const skip: string[] = [];
  for (const item of input.items) {
    const key = itemKey(item, input.voice_id, input.model_id, input.output_format);
    const entry = manifest?.items.find((e) => e.id === item.id);
    if (!force && entry?.key === key && files.has(`${item.id}.mp3`)) {
      skip.push(item.id);
    } else {
      generate.push(item);
    }
  }
  return { generate, skip };
}

// ElevenLabs bills per request-text char and reports it back; the header wins,
// the text length is the fallback.
export function parseCharCount(header: string | null, fallback: number): number {
  const n = header == null ? NaN : Number.parseInt(header, 10);
  return Number.isInteger(n) && (n as number) > 0 ? (n as number) : fallback;
}

export function withinBudget(spent: number, next: number, max: number): boolean {
  return spent + next <= max;
}
