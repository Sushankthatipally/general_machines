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

The app runs as a Docker container on a small EC2 server (arm64, ap-south-2) next to other apps, behind a shared Caddy that handles HTTPS.

How a deploy happens:

1. Every pull request runs `ci.yml`: install, lint, typecheck, unit tests, build.
2. A push to `build` runs `deploy.yml`. It runs the same checks first. If they pass, it builds an arm64 image and pushes it to `ghcr.io/sushankthatipally/plotline` with two tags: `latest` and the commit SHA.
3. It then signs in to AWS with GitHub OIDC (no stored AWS keys) and sends an SSM command to the server. The server downloads `deploy/compose.yml`, `deploy/nginx.conf` and `deploy/remote-deploy.sh` from that commit and runs the script, which pulls the image, starts it, waits for `/api/health` and prints the running containers. The job fails if the script fails.

Only one deploy runs at a time.

GitHub secrets:

- `AWS_DEPLOY_ROLE_ARN`: the IAM role GitHub assumes. It needs `ssm:SendCommand` and `ssm:GetCommandInvocation` on the server.
- `EC2_INSTANCE_ID`: the server's instance id.

The GHCR package must be public so the server can pull it without a login.

On the server, everything lives in `/opt/plotline`:

- `compose.yml` and `nginx.conf`: copied from the repo on each deploy.
- `.env`: app settings such as `GEMINI_API_KEY`. Created empty on the first deploy and never overwritten. Edit it by hand.
- `release.env`: the image tag now running.

Two containers, both on the shared `mp` Docker network, no host ports:

- `plotline`: the Next.js server on port 3000, memory capped at 192 MB.
- `plotline-edge`: nginx on port 8080, memory capped at 32 MB. Caddy sends traffic here and nginx passes it to the app.

Rate limits, per client IP (taken from the `X-Forwarded-For` header Caddy sets):

- All requests: 20 per second, bursts up to 40.
- `/api/chat`: 6 per minute, bursts up to 3. Responses stream without buffering.
- Request bodies over 64 KB are refused.

Over the limit, nginx answers `429` with a short JSON error.

To roll back, open the deploy workflow in GitHub Actions, choose "Run workflow" and put the full commit SHA of an earlier good deploy in `rollback_sha`. That skips the build and redeploys the image tagged with that SHA. On the server, `cd /opt/plotline && docker compose --env-file release.env up -d` restarts whatever release is recorded.

## Limits

Not legal advice. See `DECISIONS.md` for every assumption.
