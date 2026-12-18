# Audio credits

The `*.mp3` files here are a synthetic voice (Rachel, an ElevenLabs stock voice)
rendered once, offline, from the fixed scripts in `data/audio/input.json`
(`eleven_multilingual_v2`, about 5.2k characters of the owner's one-time credits).
No real person's voice.

The app only plays these files; it makes no text-to-speech calls at runtime.
Re-rendering needs the owner's ElevenLabs key: see `scripts/generate-audio.ts`.
