# Plot feasibility, Bangkok

A browser tool for a developer with a plot in Bangkok: draw the plot on a real map, pick the road it faces and a building type, and see the rules that apply, the 3D space a building may legally fill among the real neighbouring buildings, and concept designs that fit, each with a pass/fail checklist.

Scope: one zone, ย.8 (high-density residential), under the 2013 Bangkok City Plan.

## Run

```bash
pnpm install
pnpm dev        # http://localhost:3000
pnpm test       # unit tests (engine)
pnpm test:e2e   # end-to-end (Playwright)
```

## How it is built

- Next.js, MapLibre GL with OpenFreeMap tiles, three.js.
- `src/lib/engine.ts` is a pure function: plot, roads and building type in; rules, envelope, designs and checks out.
- Rules live as data with their source clause and confidence. See `docs/research/` and `DECISIONS.md`.

## Deploy

The app runs on a small EC2 server (arm64, ap-south-2) next to other apps, behind a shared Caddy that handles HTTPS, with an nginx edge in front of it for rate limits, compression and a maintenance page.

How a deploy happens:

1. Every pull request runs `ci.yml`: install, lint, typecheck, unit tests, build.
2. A push to `build` runs `deploy.yml`. It runs the same checks, builds an arm64 image and pushes it to `ghcr.io/sushankthatipally/plotline` (tags `latest` and the commit SHA).
3. It signs in to AWS with GitHub OIDC (no stored AWS keys) and sends an SSM command to the server, which downloads `compose.yml`, `nginx.conf`, `maintenance.html` and `remote-deploy.sh` from that commit and runs a blue/green deploy: the new version starts next to the live one, nginx switches to it once it is healthy, then the old one stops. No downtime.
4. A smoke test then checks the live site. `monitor.yml` checks it again every 15 minutes.

GitHub secrets: `AWS_DEPLOY_ROLE_ARN` and `EC2_INSTANCE_ID`. App settings such as `GEMINI_API_KEY` live only in `/opt/plotline/.env` on the server.

Full details (files on the server, rollback, caching, service worker, logs, monitors): [docs/ops.md](docs/ops.md).

## Limits

Not legal advice. See `DECISIONS.md` for every assumption.
