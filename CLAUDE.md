# General Machines assignment

Take-home for the Generalist Engineer role at General Machines (with Silicon Bricks).
Job page: https://generalmachines.ai/careers/generalist-engineer/

## Hard rules

- Stay inside this repo (`~/general_machines`). Do not read, write or install anything outside it. Install deps locally (`pnpm add`, `uv add` with a local `.venv`), never globally.
- All global rules in `~/.claude/CLAUDE.md` still apply: no deletes, no pushes, no deploys, no submits without an explicit yes in the current conversation.
- Git: commit only when asked, on a feature branch (not `main`). Commit messages are minimal (a few words). No `Co-Authored-By` lines or other attribution in commits.
- Browser: use Chrome via the chrome-devtools MCP, in the personal profile, unless Sushank says otherwise.

## Skills to use

- `sushank-build`: how we plan, build, verify, deploy and log decisions. Follow it.
- `sushank-ui`, `frontend-design`, `impeccable`, `web-design-guidelines`: look and polish.
- `next-dev-loop`, `webapp-testing`: prove changes work in the running app.
- Compound engineering: `ce-plan`, `ce-work`, `ce-code-review`, `ce-debug`, `ce-simplify-code`.
- `threejs-*` skills if the task involves 3D.

## Application MCP server

- Name `gm-hiring`, URL `https://generalmachines.ai/hiring/mcp/` (in `.mcp.json`, project scope).
- Tools: `get_assignment` (read only), `start_assignment`, `time_left`, `submit_application`, `check_submission`.
- `start_assignment` starts a 48-hour clock that cannot be paused, reset or restarted. Never call it until Sushank has seen this warning word for word and said yes:
  "The 48-hour clock runs on our server and starts the moment you start. It cannot be paused, reset or restarted. Are you sure you want to start now?"
- The access key it returns is private. Keep it in `.gm-access-key` (gitignored). Never commit it or paste it into docs.
- `submit_application` only with Sushank's explicit yes. Every value must come from him. The write-up must be his own words; do not write it for him.
- Call `time_left` when asked and before submitting.

## The assignment rules

- 48 hours, one real build that runs in a browser, any tools.
- No questions answered. Make a call and log it in `DECISIONS.md`.
- Submission: one doc with seven parts (section 5 of the brief), a live link open to anyone, a public repo, a resume link, and raw AI session transcripts starting with the session the assignment was started in (`~/.claude/projects/-Users-sushank-general-machines/`).

## Team workflow (tmux teammates)

- The controller (main session) owns `src/lib/types.ts`, `package.json`, the lockfile, configs and the `build` branch. Teammates ask the controller for new dependencies or type changes.
- Each builder teammate works only in its own worktree `.worktrees/<name>` on branch `team/<name>`, commits there with minimal messages and no attribution, and tells the controller when a commit is ready. The controller verifies (tests, lint, build, browser) and merges into `build`.
- Never commit in the main checkout, never touch another teammate's files, never push.
- File ownership: backend owns `src/lib/geometry`, `src/lib/rules`, `src/lib/design`, `src/lib/engine.ts`, `tests/unit`. UI owns `src/app`, `src/components`, `src/lib/store.ts`. Data owns `scripts/data`, `public/data`, `docs/research/04-site-data.md`. Tester owns `tests/e2e`, `docs/testing.md`.
- Plan: `docs/plans/2026-12-17-1522-feat-bangkok-plot-feasibility-plan.md`.

## Style

- User-facing text and docs: short, plain, human. No em dashes or en dashes.
