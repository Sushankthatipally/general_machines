# Operations

How Plotline is deployed, cached, watched and rolled back. Live at https://plotline.sushank.dev.

## Shape

```
browser -> shared Caddy (HTTPS) -> plotline-edge (nginx :8080) -> plotline-blue or plotline-green (Next.js :3000)
```

All containers sit on the shared `mp` Docker network with no host ports. Everything for Plotline lives in `/opt/plotline` on the server:

| Path | What |
| --- | --- |
| `compose.yml` | Copied from `deploy/` on each deploy. |
| `edge/nginx.conf`, `edge/maintenance.html` | Copied from `deploy/` on each deploy. The whole `edge/` folder is mounted into nginx. |
| `edge/upstream.conf` | One line naming the live colour. Written by the deploy script. |
| `release.env` | The live colour and the image of each colour. Written by the deploy script. |
| `.env` | App settings such as `GEMINI_API_KEY`. Created empty once, never overwritten. Edit by hand. |

## How a deploy works

1. A push to `build` runs `deploy.yml`: CI checks, then an arm64 image is built and pushed to `ghcr.io/sushankthatipally/plotline` tagged `latest` and the commit SHA. The short SHA is also the build id (`NEXT_DEPLOYMENT_ID`).
2. GitHub signs in to AWS with OIDC and sends an SSM command. The server downloads `compose.yml`, `nginx.conf`, `maintenance.html` and `remote-deploy.sh` from that commit and runs the script.
3. `remote-deploy.sh` (blue/green):
   - picks the colour that is not live, pulls the new image for it and starts it with `docker compose up --no-deps --wait`, which waits for its `/api/health` healthcheck;
   - checks the new `nginx.conf` with `nginx -t` in a throwaway container;
   - writes `edge/upstream.conf` to point at the new colour and runs `nginx -s reload`, so open connections finish on the old colour and new ones go to the new one;
   - checks `/api/health` through nginx, records the new colour in `release.env`;
   - waits 10 seconds for requests on the old colour to finish, then stops it (stopped, not removed). Both colours run together for about 15 seconds.
   If anything fails before the switch, the new colour is stopped and the live one keeps serving.
4. The workflow smoke tests the live URL (health, home page, Playwright smoke test).

Only one deploy runs at a time.

### Why blue/green and not proxy retries

The old deploy recreated the single app container, so for the time Next.js takes to boot (10 to 30 seconds on the server) there was no app at all and nginx answered 502. A retry in nginx (`proxy_next_upstream`) only helps if some other server can answer, and `compose up` cannot keep the old container running while the new one starts because they share a name. Two named services with a switch in nginx is the smallest change that keeps a healthy app behind nginx at every moment. The cost: during a deploy both colours run for about 15 seconds. Each keeps its 192 MB cap; real use is about 32 MB each, so the 412 MB shared server has room.

Measured in a throwaway Docker-in-Docker copy of the server with real images, a request every 50 to 200 ms through nginx: the old script stalled requests for the whole boot; blue to green and green to blue switches returned 0 errors.

### First deploy after this change

The edge container is recreated once (its mount changed from one file to the `edge/` folder): about 1 to 2 seconds of errors, once. The script then stops the old single `plotline` container but does not remove it, and compose warns that it is an orphan. Remove it by hand when happy: `docker rm plotline`.

### Maintenance page

When nginx cannot reach the app (502 or 504 from nginx itself), it answers `503` with `Retry-After: 15`: a small page for browsers (light and dark, reloads itself every 15 seconds) and a JSON error for `/api/*`. The app's own error responses pass through untouched.

## Rollback

- From GitHub: Actions, deploy workflow, "Run workflow", put the full commit SHA of an earlier good deploy in `rollback_sha`. It skips the build and deploys the image tagged with that SHA through the same blue/green script. No downtime.
- On the server, fastest, when the previous release is the stopped colour (see `release.env`):
  ```
  cd /opt/plotline
  docker start plotline-blue        # the stopped colour
  # wait until docker ps shows it (healthy)
  echo 'set $app http://plotline-blue:3000;' > edge/upstream.conf
  docker exec plotline-edge nginx -s reload -c /etc/nginx/plotline/nginx.conf
  sed -i 's/^PLOTLINE_ACTIVE=.*/PLOTLINE_ACTIVE=blue/' release.env
  docker stop plotline-green
  ```
- After a server reboot, Docker brings back whatever was running (`restart: unless-stopped`), so the stopped colour stays stopped. To start things by hand, start only the live colour: `docker compose --env-file release.env up -d plotline-<live colour> plotline-edge`. A bare `docker compose up -d` would start both colours.

## Caching

| Path | Cache-Control | Set by |
| --- | --- | --- |
| `/_next/static/*` | `public, max-age=31536000, immutable` | Next.js (file names are content hashes) |
| `/data/*` (map layers) | `public, max-age=86400, stale-while-revalidate=604800`, plus ETag | `next.config.ts` |
| `/api/*` | `no-store` | nginx (overrides whatever the route sets) |
| Pages | as Next.js sets them | Next.js |
| `/sw.js` | `no-cache` | the route |

nginx gzips JSON, GeoJSON, JS, CSS, SVG and text (level 6, over 1 KB); Next.js compression is off so Node does not spend CPU on it. Sizes: `buildings.geojson` 2.0 MB to 237 KB, `roads.geojson` 255 KB to 37 KB, the main CSS 79 KB to 14 KB. A revalidation with `If-None-Match` returns `304` with no body.

Map data URLs are not hashed, so a browser without the service worker may keep old data for up to a day after a deploy that changes `public/data`. The service worker refetches `/data` once per build.

## Service worker

Served at `/sw.js` by `src/app/sw.js/route.ts` with the build id baked in. Registered by `useServiceWorker()` in `src/lib/pwa.ts` (production only).

- Caches are named `plotline-pages-<build>`, `plotline-static-<build>`, `plotline-data-<build>`. When a new worker activates it deletes every other `plotline-*` cache.
- Pages: network first; the last copy of each path is kept for offline use (share links are stored by path, not by `?p=`).
- `/_next/static` and `/data`: cache first, filled once per build. `/data` is revalidated with the server when first stored.
- `/api/*` and other sites: never touched.
- A new worker waits. If the open page is from an older build, a toast says "Update available" with a Reload button; Reload activates the new worker and reloads. If the page is already from the new build, the new worker takes over quietly.
- Next.js also gets the build id (`deploymentId`), so a client navigation from an old page to a new server becomes a full reload instead of mixing files.
- If a page from an old build asks for a chunk the server no longer has (`ChunkLoadError`), the page reloads once. A second failure within a minute is left to the error screen.

## Logs

- App: `docker logs --tail 200 plotline-blue` (or `plotline-green`, whichever `release.env` says is live).
- nginx access and error log: `docker logs --tail 200 plotline-edge`.
- Docker keeps at most 3 files of 10 MB per container (`json-file`, set in `compose.yml`), so logs cannot fill the disk.
- Deploy output: the deploy run's summary in GitHub Actions has the last 40 lines from the server.

## Monitoring

`.github/workflows/monitor.yml` runs every 15 minutes (and on demand) from GitHub, with no secrets:

| Check | Passes when |
| --- | --- |
| `/api/health` | 200 and body `{"ok":true}` |
| `/` | 200 and the page title is Plotline |
| `/report?p=<sample plot>` | 200 and the report names Ratchawithi Road |
| `/data/zone-y8.geojson` | 200 and it is a FeatureCollection |

Each check gets two tries 10 seconds apart. The run summary has a table of status and time per check. Any failure fails the run, and GitHub emails the repository owner. Scheduled runs only run from the default branch (`build`).

The container healthcheck (`/api/health` every 30 seconds, every 2 seconds while starting) restarts nothing by itself; it tells the deploy when a new colour is ready.

## Security headers

Set for every path in `next.config.ts`:

| Header | Value | Why |
| --- | --- | --- |
| `Permissions-Policy` | camera, geolocation, xr-spatial-tracking, accelerometer, gyroscope, magnetometer for this site only; microphone off | AR needs the camera and motion sensors, the on-site view needs GPS |
| `Content-Security-Policy` | `frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'` | No framing, no base or plugin tricks. Script and connect rules are left out on purpose: maps, tiles, workers and the AI routes need a report-only trial first |
| `X-Frame-Options` | `DENY` | Older browsers |
| `Cross-Origin-Opener-Policy` | `same-origin` | Other sites' windows cannot reach this one |

`X-Powered-By` is off. The shared Caddy adds HSTS, `Referrer-Policy` and `X-Content-Type-Options`.

The image on GHCR is public. It holds only the built app: build arguments are `NEXT_PUBLIC_CHAT`, `NEXT_PUBLIC_GOOGLE_MAPS_KEY` (a browser key restricted by referrer) and `NEXT_DEPLOYMENT_ID`. Server secrets such as `GEMINI_API_KEY` live only in `/opt/plotline/.env` and are read at runtime; `.dockerignore` keeps `.env*` and `.secrets` out of the build.

Actions logs are public too: the AWS account id is masked, the role and instance id are secrets (masked by GitHub), and the SSM command id is masked.

## Housekeeping

- Old images build up on the server, one per deploy. Each deploy prints which ones are older than the newest 5 tags (never `latest` or the two in `release.env`). Removing them is off: `PRUNE_IMAGES` defaults to 0. Turning it on needs Sushank's OK; then in `deploy.yml` change `sudo -H -u ec2-user bash` to `sudo -H -u ec2-user env PRUNE_IMAGES=1 bash`.
- To look by hand: `docker image ls ghcr.io/sushankthatipally/plotline`.
- Memory: each colour is capped at 192 MB, nginx at 32 MB.
