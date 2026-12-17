# 06. Feature ideas beyond the plan

Written 2026-12-17 15:55 IST. Research only, nothing built. Deadline 2026-12-19 15:13 IST.

## 1. AI chat

**The one rule: the model never does the maths or states the law. The engine does. The model only explains engine output and proposes input changes.**

What it should answer:

- "Why can't I go higher?" Reads the binding check and the envelope's `maxHeightM`, names the rule and clause.
- "What if the road were 12 m?" Calls a tool, the engine reruns, the model reports the before and after numbers.
- "Explain clause 15 in English." Quotes the rule record (Thai name, value, source) and says it in plain words.
- "Which design gives more units?" Compares the two design summaries.

Grounding:

- Context per request: `metrics`, `rules`, `ruleRecords`, `warnings`, and a design summary (totals and `checks`, no polygons, no slices). About 3 to 5k tokens.
- System prompt: answer only from this JSON, cite `ruleId` and clause for every claim, say "not in my sources" otherwise, never promise approval.
- Tools (zod validated, ranges clamped):
  - `what_if({ roadWidthM?, buildingType?, disabledRules? })`: runs the pure engine on the server with the plot sent by the client, returns a metrics diff. Changes nothing.
  - `propose_inputs(...)`: same fields. The UI shows an "Apply" button, and the store changes only when the user clicks. No silent edits, no geometry edits.
- Citations render as chips that scroll to the rule row.

Model (verify in AI Studio before wiring, sources disagree):

- Flash-Lite stable id is reported as `gemini-3.5-flash-lite`. The newest stable Flash is reported as `gemini-3.7-flash` on one docs snapshot and 3.8 on another.
- Free tier, from third-party readings taken in October: Flash about 5 requests a minute and 20 a day, Flash-Lite about 500 a day, Pro none. Limits are per project, not per key. Google's page no longer shows a free table.
- **20 a day will die in the reviewers' first session.** Either turn on billing with a hard spend cap (Tier 1 is reported at about 10,000 a day on Flash) or use Flash-Lite. Recommended: billing on, Flash, cap about 5 USD.

Serving and safety:

- Next.js route `src/app/api/chat/route.ts`, Node runtime, streaming through the AI SDK with `@ai-sdk/google`. Key in Vercel env only, never `NEXT_PUBLIC`. (Vercel's default advice is AI Gateway; the user's own Gemini key is the reason to go direct.)
- Limits: 400 characters per message, last 8 turns, 500 output tokens, 3 tool steps.
- Rate limit: in-memory per IP (about 10 a minute, 60 a day) plus a global daily counter. This is best effort on shared instances. The real backstop is the Google spend cap. A Vercel firewall rate rule on `/api/chat` is worth adding if the plan allows it.
- Legal advice: a fixed line under the chat, "Explains the rules this tool applies. Not legal advice or approval." The prompt refuses "will this get a permit".
- Fallback: on missing key, 429 or timeout, the chat shows "AI is unavailable" and the suggestion chips still work, answered by plain code from the engine (see "Why this limit" below). The tool never depends on the chat.

## 2. Other features, ranked

| Feature | Hours | Call | Why |
|---|---|---|---|
| Shareable URL state (plot, roads, type, toggles in the hash) | 1.5 | BUILD NOW | Reviewers and tests can open exact break cases. Needed for presets and the live call. |
| Preset plots (1 rai square, L-shape, trapezoid, corner, 8 m soi) | 1 | BUILD NOW | First 10 seconds of a review. Each is just a URL, and they match AE1 to AE8. |
| "Why this limit" explainer in code (binding rule per design, per height) | 1.5 | BUILD NOW | Shows thinking, needs no AI, and is the chat's fallback and its best context. |
| Edge lengths and live area while drawing | 1 | BUILD NOW | Without it nobody can check our numbers by hand. |
| AI chat MVP | 3.5 | BUILD NOW, after the gate | The user's main ask. Safe only because of the three rows above. |
| "What changed" numbers when a rule toggles (+312 sqm, +2 floors) | 1 | IF TIME | The plan's ghost outline already shows it. Numbers make it land. |
| Compare designs side by side | 1 | IF TIME | Data exists. One table. |
| One-page print view | 2 | IF TIME | Client-ready feel. Printing the map canvas is the risk. |
| Station within 500 m | 1.5 | IF TIME, only if office ships | In ย.8 it affects office over 5,000 sqm and hotels, not condos (see `05-rule-verification.md`). Until then a manual tick box, 20 minutes. |
| Assumptions and limits page | 0.5 | IF TIME | Cheap proof of research depth. |
| Road cross-section of the 2x height rule | 2 | SKIP | Nice, but the 3D view shows it. |
| Sun and shadow study | 4+ | SKIP | Not in the brief, no rule uses it. |
| Unit mix and revenue | 3 | SKIP | Invented prices hurt trust. Out of scope in the plan. |
| Thai and English toggle | 3 | SKIP | Rule rows already show Thai names. |
| FAR bonuses | 3 | SKIP | Sources disagree on two formulas. |

## 3. Chat scope proposal

One teammate, own worktree `.worktrees/chat`, about 3.5 hours.

- Owns only: `src/app/api/chat/`, `src/components/chat/`, `src/lib/chat/` (context builder, prompt, tool schemas, fallback answers).
- Asks the controller for: `ai`, `@ai-sdk/google`, `@ai-sdk/react`, `zod`. Reads the installed AI SDK docs in `node_modules/ai/docs/` before coding.
- Reads `EngineResult` and `PlotInput` from the store. Writes to the store only through one `applyInputs` action the UI teammate exposes.
- UI: a collapsed button at the bottom of the right panel that opens a drawer. Four suggestion chips. Hidden unless `NEXT_PUBLIC_CHAT=1`.

Order:

1. 0.5 h: context builder and fallback answers, unit tested against the fixture. No key needed.
2. 1 h: route with streaming, limits and `what_if`.
3. 1 h: drawer, chips, citations, Apply button.
4. 1 h: break it. Prompt injection, 429, no key, empty plot, engine error, Thai questions.

It cannot block the 2026-12-18 13:00 gate: it builds against the stub engine today, merges only after the gate passes, and ships behind the flag. If it is not solid by the 2026-12-19 11:00 freeze, the flag stays off and the code-only explainer stays.

Decisions for Sushank: turn on Gemini billing with a cap (yes or no), and confirm the chat ships behind a flag.

## Sources

- https://ai.google.dev/gemini-api/docs/rate-limits
- https://ai.google.dev/gemini-api/docs/models
- https://www.aifreeapi.com/en/posts/gemini-api-rate-limits-per-tier
- https://imisofts.com/blog/gemini-api-free-tier-limits/
- https://aiplug.work/en/blog/gemini-free-tier-limits
