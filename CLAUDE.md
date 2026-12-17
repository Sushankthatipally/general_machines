# General Machines assignment

Take-home for the Generalist Engineer role at General Machines (with Silicon Bricks).
Job page: https://generalmachines.ai/careers/generalist-engineer/

## Hard rules

- Stay inside this repo (`~/general_machines`). Do not read, write or install anything outside it. Install deps locally (`pnpm add`, `uv add` with a local `.venv`), never globally.
- All global rules in `~/.claude/CLAUDE.md` still apply: no deletes, no pushes, no deploys, no submits without an explicit yes in the current conversation.
- Git: commit only when asked, on a feature branch (not `main`). Commit messages are minimal (a few words). No `Co-Authored-By` lines or other attribution in commits.
- Browser: use Chrome via the chrome-devtools MCP, in the personal profile, unless Sushank says otherwise.
- Fixed rule for every agent: this is a personal project. Never use, read, open, attach to, copy from or mention any of Sushank's employer or work projects, accounts, repos, files, folders, Docker containers/networks/images, cloud resources, Chrome profiles or tabs. Do not name them in code, docs, commits, messages or reports. Use only resources named for this project (plotline, general_machines) or ones Sushank points to in this session. If you come across something work-related, leave it alone and do not mention it.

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

## Standing instructions from Sushank (keep this list updated as he adds more)

- Team: teammates run as named agents in tmux panes in this window. The controller plans, verifies every commit and merges. Use Opus for builders (backend, ui), Sonnet for reading, web search, data and testing, Fable for plan reviews and brainstorms.
- When a teammate's work is done and integrated, shut it down and close its pane. Keep only active teammates open.
- Flow: `ce-plan` then `ce-work`; a `/loop` every 10 minutes verifies teammate commits, merges passing ones into `build`, and sends fixes back.
- Use Sushank's skills: `sushank-build`, `sushank-ui`, the `threejs-*` skills, and the compound engineering skills.
- GitHub: personal account `Sushankthatipally` (gh active account), repo `Sushankthatipally/general_machines` (public). Repo-local git identity uses the GitHub no-reply email. No pushes without a yes.
- AWS: profile `pulse`. A `t4g.nano` in ap-southeast-7 (`gm-th-proxy`) gives a Thai IP over an SSH SOCKS tunnel on 127.0.0.1:1080 (key in `.secrets/`, gitignored). Sushank approved terminating the instance once the Thai-IP work is done.
- AI: Gemini only, key in `.env.local` as `GEMINI_API_KEY` (gitignored) and in Vercel env. Never in the repo or in chat logs. Model id in an env var.
- UI animation: use Motion (formerly Framer Motion, package `motion`, import from `motion/react`). Respect reduced motion.
- Deploy: GitHub Actions builds an arm64 Docker image to GHCR and deploys through AWS SSM (GitHub OIDC role) to the existing EC2 `market-pulse` (ap-south-2), behind the shared Caddy plus an nginx rate limiter, at `plotline.sushank.dev` (DNS at name.com, set through Chrome). Pushing `build` to GitHub is approved for this pipeline.
- Build features one by one: verify each (tests, browser, mobile width) and deploy it before moving on.
- Product asks so far: 3D camera controls in the map viewport, an AR view of the design on phones, responsive mobile layout, installable web app (PWA), AI chat, office type, corner plots, competitor-informed features (docs/research/08-competitors.md).
- CI/CD shape: one deploy job with named steps (checkout, Resolve target, setup buildx, Log in to GHCR, Build and push, AWS credentials, Deploy, Smoke test), actions pinned to commit SHAs, Docker Build summary and a deploy summary table in the run summary, GitHub environment `production` with the live URL.
- 3D: neighbours must read as real lit 3D buildings (opaque, sun shading, edges) in every view; camera supports two-finger rotate/tilt (touch and trackpad), an Orbit mode, and is clamped so it never dives inside buildings.
- Permits and approvals: show which approvals, registrations and official services a project needs (computed from the plot's results), with agencies, order, documents and links (docs/research/10-permits.md).
- When Sushank gives a new standing instruction, add it here.

## Style

- User-facing text and docs: short, plain, human. No em dashes or en dashes.
