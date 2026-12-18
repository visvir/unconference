// One-time render of data/audio/input.json through ElevenLabs text-to-speech.
// Owner-run only (spends ElevenLabs credits); the app never calls this.
//   ELEVENLABS_API_KEY=... node --experimental-strip-types --no-warnings scripts/generate-audio.ts [--dry-run] [--force] [--input data/audio/input.json] [--max-chars N]
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { itemKey, parseCharCount, planRun, validateInput, withinBudget, type Manifest } from "./audio-lib.ts";

const API = "https://api.elevenlabs.io/v1/text-to-speech";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function usage(): never {
  console.error("usage: generate-audio.ts [--dry-run] [--force] [--input path] [--max-chars N]");
  process.exit(1);
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  let dryRun = false;
  let force = false;
  let inputPath = "data/audio/input.json";
  let maxChars = 0;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "--dry-run") dryRun = true;
    else if (a === "--force") force = true;
    else if (a === "--input") inputPath = args[++i] ?? usage();
    else if (a === "--max-chars") maxChars = Number(args[++i]) || 0;
    else usage();
  }
  if (!existsSync(inputPath)) {
    console.error(`missing ${inputPath}`);
    process.exit(1);
  }
  const input = JSON.parse(readFileSync(inputPath, "utf8"));
  const v = validateInput(input);
  if (!v.ok) {
    console.error(`invalid input:\n- ${v.errors.join("\n- ")}`);
    process.exit(1);
  }
  const max = maxChars > 0 ? maxChars : input.max_chars;
  const dir = "public/audio";
  mkdirSync(dir, { recursive: true });
  const manifestPath = `${dir}/manifest.json`;
  const manifest: Manifest | null = existsSync(manifestPath)
    ? JSON.parse(readFileSync(manifestPath, "utf8"))
    : null;
  const files = new Set(readdirSync(dir).filter((f) => f.endsWith(".mp3")));
  const plan = planRun(input, manifest, files, force);
  const spent0 = force ? 0 : (manifest?.spent_chars ?? 0);
  const todo = plan.generate.reduce((n, it) => n + it.text.length, 0);
  console.log(`${plan.generate.length} to generate (~${todo} chars), ${plan.skip.length} skipped, budget ${spent0 + todo}/${max} chars`);
  if (dryRun) {
    for (const it of plan.generate) console.log(`  + ${it.id} (${it.text.length})`);
    if (!withinBudget(spent0, todo, max)) {
      console.error("dry run: over budget");
      process.exit(3);
    }
    return;
  }
  if (plan.generate.length === 0) {
    console.log("0 generated, everything is up to date");
    return;
  }
  const apiKey = process.env.ELEVENLABS_API_KEY;
  if (!apiKey) {
    console.error("set ELEVENLABS_API_KEY in your shell (never commit it) and rerun");
    process.exit(2);
  }
  let spent = spent0;
  const entries = force ? [] : [...(manifest?.items ?? [])];
  let done = 0;
  for (const item of plan.generate) {
    if (!withinBudget(spent, item.text.length, max)) {
      console.error(`budget exceeded before ${item.id} (${spent}/${max} spent); rerun later or raise --max-chars`);
      process.exit(3);
    }
    const url = `${API}/${input.voice_id}?output_format=${encodeURIComponent(input.output_format)}`;
    let res: Response;
    try {
      res = await fetch(url, {
        method: "POST",
        headers: { "xi-api-key": apiKey, "Content-Type": "application/json" },
        body: JSON.stringify({ text: item.text, model_id: input.model_id }),
      });
    } catch (e) {
      console.error(`network error on ${item.id}: ${(e as Error).message}`);
      process.exit(1);
    }
    if (!res.ok) {
      console.error(`${item.id}: HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
      process.exit(1);
    }
    const chars = parseCharCount(res.headers.get("xi-character-count"), item.text.length);
    const bytes = Buffer.from(await res.arrayBuffer());
    writeFileSync(`${dir}/${item.id}.mp3`, bytes);
    spent += chars;
    done++;
    const entry = { id: item.id, key: itemKey(item, input.voice_id, input.model_id, input.output_format), chars };
    const at = entries.findIndex((e) => e.id === item.id);
    if (at >= 0) entries[at] = entry;
    else entries.push(entry);
    writeFileSync(
      manifestPath,
      JSON.stringify(
        {
          voice_id: input.voice_id,
          model_id: input.model_id,
          output_format: input.output_format,
          max_chars: max,
          spent_chars: spent,
          generated_at: new Date().toISOString(),
          items: entries.map((e) => ({ ...e, file: `${e.id}.mp3` })),
        },
        null,
        2,
      ) + "\n",
    );
    console.log(`  ✔ ${item.id} (${chars} chars)`);
    await sleep(500); // space out requests: deterministic order, no rate-limit surprises
  }
  console.log(`${done} generated, ${plan.skip.length} skipped, ${spent}/${max} chars spent`);
}

void main();
