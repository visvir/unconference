<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# AGENTS.md: rules for any coding agent working on ACL Co-pilot

This file is for any AI coding agent (Codex, Cursor, Copilot, Gemini CLI, Claude Code or others). It carries
over the rules from `CLAUDE.md`, which was the harness for the four-hour build on 22 November 2026, and updates
them for the project as it is now: a finished, award-winning prototype in maintenance mode. `CLAUDE.md` is
kept as a historical record; **where the two differ, this file wins.**

Read `HANDOVER.md` first on every new session. It holds current status, access, branches and known limits.

## What the project is

**ACL Co-pilot**: an AI rehab co-pilot for people recovering from ACL knee surgery. The founder built it solo
and it won first prize at the Speedrun: Buildathon powered by Anthropic (Builders' Day, Product
(Un)Conference '26, Bengaluru, 22 Nov 2026).

- **Live:** https://unconference-ruby.vercel.app (`?demo=1` replays saved model responses at no cost)
- **Repo:** public on GitHub (`origin`). `main` is the live site.
- **The core flow:** Home → squat form check (video → 8 frames → Claude) → daily check-in (typed or voice,
  English or Hinglish) → warning-sign check (rule) → today's plan (rule, Claude explains).

### The design principle that must not change

**The AI observes and explains. Tested code decides.** Nothing safety-critical may depend on a model's output.
The warning-sign check, the plan rule and the 10-minute plan live in `lib/rules.ts`; the live-coach logic in
`lib/pose.ts`. Both are pure functions with unit tests. Model outputs are parsed against Zod schemas, then
clamped and cleaned by code before display. Never move a safety decision into a prompt.

## Current state of the AI credits (important)

The Anthropic Console API credits used for the build are **used up**. Consequences:

- Live calls to `/api/audit`, `/api/rom`, `/api/notes` and `/api/explain` will fail until the balance is
  topped up or a new `ANTHROPIC_API_KEY` is set in Vercel (then redeploy).
- **Demo mode (`?demo=1`) and the bundled samples keep working**, because they replay cached responses from
  `data/cache/`. Keep it that way: any change must leave the demo path working with zero API calls.
- Do not run anything that spends API credits (live model calls, re-recording the cache) unless the owner
  asks for it explicitly.
- If a paid route fails, it must fail gracefully with a clear message, never a crash or a blank screen.

## Stack

Next.js 16 App Router · TypeScript · Tailwind CSS 4 · Recharts · Zod · `@anthropic-ai/sdk` ·
MediaPipe Tasks Vision (live coach, on device) · Sarvam speech-to-text `saaras:v4` (voice) · Vercel.

| Model | Used for |
|---|---|
| `claude-opus-5-5` | Squat form check, knee bend from a photo (vision, where quality matters) |
| `claude-sonnet-5-5` | Plan explanation, physio's advice extraction (fast, cheap) |

Models are called **server-side only** (`app/api/*/route.ts`), never from the browser.

## Layout

| Path | What it is |
|---|---|
| `app/` | Pages (`page.tsx`, `audit`, `checkin`, `check`, `live`, `notes`, `progress`, `rom`, `unlock`) and API routes (`audit`, `explain`, `notes`, `rom`, `transcribe`, `share/whatsapp`, `unlock`) |
| `components/` | UI pieces (TodayPlan, QuickPlan, RomChart, VoiceInput, ShareProgress, ActivityWidget, WeekStrip, DemoLink) |
| `lib/` | Pure logic: `rules.ts`, `pose.ts`, `guard.ts` (owner lock), `audit.ts`, `rom.ts`, `notes.ts`, `summary.ts`, `frames.ts`, `patient.ts`, `activity.ts`, `types.ts` |
| `data/` | Seeded patient, sample activity, test cases, and `cache/` (saved model responses for demo mode) |
| `public/samples/` | Sample clips, photo and physio note; sources in `CREDITS.md` |
| `scripts/` | `verify.sh`, `run-tests.sh` and `test-*.ts` unit tests; `clock.sh`, `lane.sh` are build-day only |
| `evals/run.sh` | End-to-end checks against a running site |
| `.claude/` | Claude Code hooks, skills and the demo-critic agent (build-day tooling) |

Docs: `README.md` (what it is, real vs mocked), `HANDOVER.md` (status, ops), `DEMO.md` (stage script and eval
list), `PITCH.md`, `ROADMAP.md`, `DESIGN.md` ("ink + volt on paper" visual brief).

## Commands

```bash
npm install
npx next dev -p 3005                       # http://localhost:3005
npm test                                   # unit checks (scripts/run-tests.sh)
BASE=http://localhost:3005 evals/run.sh    # end-to-end checks (default target is production)
scripts/verify.sh                          # lint, types, unit tests, build, evals, secret scan
vercel deploy --prod --yes                 # deploy to production
```

A local `next build` inside this OneDrive folder can fail with `ENOTEMPTY` or `ETIMEDOUT`. That is a sync
problem, not a code error: pause OneDrive or build from a copy outside it.

## The working loop (carried over, still non-negotiable)

1. **`scripts/verify.sh` is the definition of done.** Run it after every meaningful change. Never claim
   something works without having run it. Fix failures; don't argue with them. It also scans for secrets.
2. **Test first.** Every bug fix starts as a failing test. A new behaviour that matters for the demo gets an
   eval case (in `evals/run.sh` and `DEMO.md`) before the code.
3. **Check what tests can't see.** For UI changes, look at the page (screenshot it) and compare with
   `DEMO.md` and `DESIGN.md`. After a deploy, check the **production** link, not just localhost.
4. **Small commits after every green verify.** `main` must always be demoable.
5. **Re-read `DEMO.md` before adding anything** and confirm the core flow still matches it.

## Rules

### Secrets and safety
- **Never read, print or commit `.env`, `.env.*` or `.hackathon/env`.** Keys: `ANTHROPIC_API_KEY`,
  `SARVAM_API_KEY`, `DEMO_ACCESS_CODE`. The owner pushes them to Vercel; don't pipe secrets yourself.
- Env vars reach only deployments made after they're added: redeploy after any change.
- Keep the owner lock (`lib/guard.ts`) on every route that spends money. With no `DEMO_ACCESS_CODE` set, paid
  routes must refuse. Evals check that locked routes answer "locked"; keep them passing.
- Keep the security headers in `next.config.ts` (camera and microphone allowed for this site only).
- No destructive git: no force-push, `reset --hard`, `git clean` or `rm -rf` without the owner's explicit OK.
  Purging old history (open item in `HANDOVER.md`) needs the owner's go-ahead.

### Product
- **No login in front of the product.** The demo link must work for anyone, on a phone.
- **One user, one flow, done well.** The owner prefers a tight scope ("do one thing extremely well"). Don't
  add features that weren't asked for.
- **Mocked = said out loud.** Anything seeded, sampled or faked goes in README's "What is real and what is
  mocked" (and `HANDOVER.md` Known limits) in the same commit.
- **Not a medical product.** All outputs are observations to discuss with a physio or surgeon, never a
  diagnosis. Keep that framing in all copy.
- **Clinical content is the owner's call.** The founder is an ACL patient and decides on rules, thresholds and
  medical copy. If you have expert or clinical feedback, report it to the owner; don't change rules or
  medical wording on your own.
- No real people's names, faces or voices in the repo (they were removed in the privacy pass). Use stock or
  fictional samples and credit them in `public/samples/CREDITS.md`.

### Code
- Boring, well-known stack. One repo, one deploy, seeded data, hard-coded config.
- Use AI where it does the core job; deterministic code checks anything that must be right.
- Structured model output against a Zod schema, then clamp and clean in code.
- Video never leaves the device: only ~8 small frames are sent. Live-coach camera stays in the browser.
- Hinglish must stay checkable: voice is transcribed to Roman script so the warning-sign rules still match.

### Docs and communication
- Keep `README.md`, `HANDOVER.md` and `DEMO.md` current and commit doc updates with the code they describe.
- Explain as you go: after each significant change, a one-line "how it works" so the owner can explain it.
- Keep replies short.
- Commit and push only when the owner asks, or within an agreed loop: review the diff, fix the blockers,
  verify green, then commit and deploy.

## Build-day rules that no longer apply

These were for the 22 Nov 2026 four-hour Speedrun and are retired: the `scripts/clock.sh` time box and phases
(the clock hook now always prints "LOCKED"; ignore it), the submission deadline, the mentor check-in, the
freeze, the `/kickoff`, `/freeze` and `/lanes` skills, and the parallel worktree lanes. The tags
`submission` and `final-before-lock` mark the code as judged; don't move them.

## Open housekeeping (from HANDOVER.md)

- Purge old git history of removed media and names (rewrites history; owner approval needed).
- Delete old Vercel deployments.
- Set a spend limit in the Anthropic Console, and top up credits if live AI should work again.
- `google-health` branch (real Google Health sign-in) is unmerged; the Activity card stays sample data.
