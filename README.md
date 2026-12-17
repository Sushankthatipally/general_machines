<p align="center">
  <img src="docs/logo.svg" alt="Plotline" width="96">
</p>

<h1 align="center">Plotline</h1>

<p align="center">
  What can you build on a Bangkok plot? Draw the plot on a real map, pick the road it faces and a building type, and
  Plotline shows the rules that apply (each with its source clause), the 3D space a building may legally fill among
  the real neighbouring buildings, and two concept designs that fit, each with a pass/fail checklist. One zone, ย.8
  (high-density residential) under the 2013 Bangkok City Plan, done properly.
</p>

---

<p align="center">
  <a href="https://plotline.sushank.dev"><b>Live app</b></a> ·
  <a href="DECISIONS.md"><b>Decisions</b></a> ·
  <a href="docs/research"><b>Research</b></a>
</p>

---

## Screenshots

All taken from the live site. The sample plot is 1,788 sqm on Nakhon Chai Si Road (12.5 m), zone ย.8.

### Start: draw a plot, try the sample, or find open land
![Empty state](docs/screenshots/01-empty.jpeg)

### The answer: 10,720 sqm, why it stops there, and two designs that fit
![Answer and designs](docs/screenshots/02-answer.jpeg)

### Rules: each with its value on this plot, its source clause and how sure we are; shape rules can be switched off
![Rules tab](docs/screenshots/03-rules.jpeg)

### Checks: pass or fail per rule for the selected design, with the margin
![Checks tab](docs/screenshots/04-checks.jpeg)

### Permits: the approvals this design needs, in order, with agencies, documents and links
![Permits tab](docs/screenshots/05-permits.jpeg)

### The legal limit: the most the setbacks and height planes allow (18,034 sqm here, before floor area caps)
![Envelope](docs/screenshots/06-envelope.jpeg)

### Real city 3D: the design in Google's photoreal 3D city, inside the map area
![Real city 3D](docs/screenshots/07-real-city-3d.jpeg)

### Real-life view: the design drawn into Google Street View from the road
![Real-life view](docs/screenshots/08-real-life-view.jpeg)

### Client report: a printable page with the site plan, numbers and checks
![Client report](docs/screenshots/09-report.jpeg)

### Thai mode (`?lang=th`), with rai-ngan-wah areas
![Thai mode](docs/screenshots/10-thai.jpeg)

### Open-land search from the chat: real open spots in the demo area, shown on the map
![Open land search](docs/screenshots/11-open-land-chat.jpeg)

| Phone: map and answer | Phone: results sheet | Phone: chat with rule citations |
|---|---|---|
| ![Phone map](docs/screenshots/12-phone-map.jpeg) | ![Phone results](docs/screenshots/13-phone-results.jpeg) | ![Phone chat](docs/screenshots/14-phone-chat.jpeg) |

---

## Architecture

Everything that decides a number runs in one pure function, `computeFeasibility`, in the browser. It runs again on
every edit (a corner drag, a road width, a building type, a rule switch), so the map, panels, chat and report always
show the same result.

```mermaid
graph TD
    draw[Draw or load a plot<br/>terra-draw on MapLibre, share link, chat, open-land search] --> input[PlotInput<br/>outline, road edges and widths, building type, rule switches]
    input --> engine[computeFeasibility<br/>src/lib/engine.ts]
    engine --> rules[Rules as data<br/>rules/y8.ts, rules/evaluate.ts]
    rules --> env[Envelope<br/>Clipper2 offsets per edge, road height planes,<br/>low-rise and high-rise regimes, 1 m slices]
    env --> designs[Designs<br/>tower and mid-rise slab,<br/>each floor clipped to its plate]
    designs --> checks[Checklist<br/>pass or fail per rule, with margin]
    checks --> result[EngineResult]
    result --> map3d[3D layers<br/>MapLibre and three.js, Photoreal 3D, Street View, AR]
    result --> panels[Panels<br/>answer, checks, rules, permits, money, nearby]
    result --> chat[Chat<br/>Gemini explains the result and cites rule ids]
    result --> report[Client report<br/>/report, print to PDF]
```

```
src/lib/
  engine.ts       computeFeasibility: plot, roads, type, switches in; rules, envelope, designs, checks out
  geometry/       local metre frame, plot cleaning, road frontages, Clipper2 shapes, sliceAt(h)
  rules/          y8.ts: every rule as a record with source clause and confidence; evaluate.ts; stations.ts
  design/         generate.ts (massings), checklist.ts (pass/fail), units.ts (unit mix, parking)
  explain.ts      "why this limit" sentences, shared by the panel and the chat
  permits.ts      the approval path for a design, from docs/research/10-permits.md
  facade/         building faces, neighbour buildings and sun shading for the 3D map
  earth/          Google Photorealistic 3D Tiles scene with the plot, design and labels on top
  street/         Street View panorama maths, the design drawn into the photo
  ar/             GLB export of a design for AR on phones
  render/         AI concept render: capture, mask, prompt, request
  value/          land value and rough developer numbers (Money tab)
  context/        nearby stations, schools, hospitals, parks, and flood data (Nearby tab)
  landsearch/     open-land search over 374 baked spots
  geocode/        place search: coordinates, baked names, Photon, then Nominatim
  chat/           prompt, engine context, tools, code fallback, rate limits
  ai/             one place that picks the model (AI Studio key or Vertex) and the usage caps
  i18n/           English and Thai messages, Thai units and dates, LINE share
src/app/
  page.tsx, report/          the app and the client report
  api/chat                   the chat (streams; tools rerun the engine)
  api/render                 the AI concept render
  api/ar                     a design as GLB
  api/geocode, api/health    place search, health check
public/data/      zone ย.8 polygons, buildings, roads, stations, rail, open land, land value, context
```

---

## How the answer stays honest

**Rules are data, with sources.** Each of the 28 rule records in `src/lib/rules/y8.ts` carries its source clause
and a confidence: 8 are verified against the Bangkok City Plan Gazette text, 20 are marked "secondary" because the
building-law clauses could only be read on a consolidated third-party copy (the official PDFs would not read). The UI
shows the source and confidence on every rule. See [rule verification](docs/research/05-rule-verification.md).

**Where laws overlap, the stricter one wins, and both are shown.** For example open space is checked both as 30% of
the land (Bangkok ordinance) and as 30% of the largest floor (MR55). Every such call is one line in
[DECISIONS.md](DECISIONS.md).

**Numbers come from code, not the model.** The chat sees the engine result (numbers, rules, checks, permits) and is
told never to compute areas, heights or setbacks itself. It cites the rule behind each claim as `[rule-id]`, and only
ids from the rule list. "What if" questions call a tool that reruns the engine. The suggestion chips have answers
written in code, so they work with no model at all.

**The chat is measured.** 50 eval cases in `evals/chat-dataset.jsonl`, with every expected value written by the
engine, not by hand. Latest run of the code fallback: fact recall 98%, citation recall 97%, 0 invalid citations,
0 of 589 numbers ungrounded, safety 50 of 50. The live model run is not measured yet. See [evals](docs/evals.md).

**Station exception.** Within 500 m of an open rail station (Gazette clause 15 (8), (11), (12)) the hotel 50 room cap
and the office and shop road tiers are lifted (office stays capped at 10,000 sqm). Measured in a straight line from the plot centre; the station table is
a checked copy of `public/data/stations.geojson`.

**Floor areas add up.** Every design is built floor by floor, each floor clipped to the legal plate at its base and
top. The displayed floors are whole square metres that sum exactly to the displayed total (a unit test checks it), and
the floor table in the app adds up to the headline number (an end-to-end test checks it).

**Tests.** 553 unit tests in 45 files (engine, rules, geometry, designs, chat, permits, i18n and more) and 65
Playwright tests (drawing odd shapes, presets, road widths, rule switches, share links, phone layout, chat, report).

---

## Requirements coverage

| Brief | Where |
|---|---|
| Input: plot, location or zone, road, building type | Drawn on the map (`components/map/PlotMap.tsx`), zone from official ย.8 polygons (`public/data/zone-y8.geojson`), road edges and widths (`panels/RoadEdges.tsx`), type picker (`panels/TypePicker.tsx`) |
| Output: the rules that apply | `lib/rules/y8.ts`, `lib/rules/evaluate.ts`, shown in `panels/RulesList.tsx` |
| Output: the space the building may fill | `lib/geometry/slicer.ts` (`sliceAt`), envelope in `lib/rules/evaluate.ts`, drawn by `components/map/layers.ts` |
| Output: 2+ designs, each with a pass/fail checklist | `lib/design/generate.ts`, `lib/design/checklist.ts`, `panels/Checklist.tsx` |
| One zone, done properly | ย.8 only; every judgment call in `DECISIONS.md` |
| Any plot shape | terra-draw polygons; `lib/geometry/plot.ts` cleans the ring and rejects self-crossing or zero-area outlines; L-shapes and corner plots tested |
| Accurate | Setbacks are per-edge Clipper2 offsets of the real outline; road height planes measured to the far side of the road; each shape rule has a switch so its effect shows; floors sum to the total |
| Real site | OSM buildings with heights from OSM or Google Open Buildings 2.5D, OSM roads, Photoreal 3D, Street View |
| Live | `components/use-feasibility.tsx` reruns the engine on every edit with no reload; envelope recompute stays under 30 ms on corner plots |
| Finished | Phone layout, PWA, Thai, client report, AR, deployed with blue/green and monitored |

---

## Tech stack

| Layer | Technology |
|---|---|
| App | Next.js 16.5, React 19.3, TypeScript 5.9, Tailwind CSS 4.3, Motion, zustand |
| Map and 3D | MapLibre GL 6.22 with OpenFreeMap tiles, three.js 0.187, terra-draw, 3d-tiles-renderer (Google Photorealistic 3D Tiles), Google Street View tiles, model-viewer for AR |
| Geometry | clipper2-ts (offsets and booleans on millimetre integers), Turf |
| AI | AI SDK 7 with Gemini (`@ai-sdk/google`, `@ai-sdk/google-vertex`) |
| Data | OpenStreetMap (Overpass), Google Open Buildings 2.5D, BMA zoning server, Esri World Imagery |
| Tests | Vitest, Playwright |
| Deploy | Docker (arm64), GitHub Actions, GHCR, AWS SSM, nginx, Caddy |

---

## Run locally

```bash
pnpm install
pnpm dev                 # http://localhost:3005
```

Optional settings in `.env.local`:

| Name | What |
|---|---|
| `GEMINI_API_KEY` | Turns on the chat and the AI render. Without it the chat answers the suggestion chips from code. |
| `GEMINI_MODEL`, `GEMINI_IMAGE_MODEL` | Model ids (defaults `gemini-3.5-flash-lite` and `gemini-3.1-flash-image`) |
| `AI_PROVIDER=vertex`, `GOOGLE_VERTEX_PROJECT`, `GOOGLE_VERTEX_LOCATION` | Use Vertex AI instead of the AI Studio key |
| `NEXT_PUBLIC_GOOGLE_MAPS_KEY` | Real city 3D and Street View |
| `NEXT_PUBLIC_CHAT=1` | Shows the chat dock |

## Tests

```bash
pnpm test                # 553 unit tests
pnpm lint && pnpm typecheck

# end to end: the browser goes into node_modules
PLAYWRIGHT_BROWSERS_PATH=0 pnpm exec playwright install chromium --only-shell
NEXT_PUBLIC_CHAT=1 PLAYWRIGHT_BROWSERS_PATH=0 pnpm test:e2e                                 # local build
PLAYWRIGHT_BROWSERS_PATH=0 SMOKE_URL=https://plotline.sushank.dev pnpm test:e2e            # the live site
```

What each suite covers and what broke while writing it: [docs/testing.md](docs/testing.md).

---

## Deploy

A small arm64 EC2 server (ap-south-2) shared with other apps: a shared Caddy handles HTTPS, an nginx edge in front of
the app handles rate limits, compression and a maintenance page.

1. Every pull request runs `ci.yml`: install, lint, typecheck, unit tests, build.
2. A push to `build` runs `deploy.yml`: the same checks, then an arm64 image pushed to
   `ghcr.io/sushankthatipally/plotline` (tags `latest` and the commit SHA).
3. GitHub signs in to AWS with OIDC (no stored AWS keys) and sends an SSM command. The server pulls the deploy files
   from that commit and runs a blue/green deploy: the new version starts beside the live one, nginx switches once it is
   healthy, then the old one stops. No downtime.
4. A smoke test checks the live site; `monitor.yml` checks it again every 15 minutes.

GitHub secrets: `AWS_DEPLOY_ROLE_ARN`, `EC2_INSTANCE_ID`. App settings such as `GEMINI_API_KEY` live only in
`/opt/plotline/.env` on the server. Full details (rollback, caching, service worker, logs): [docs/ops.md](docs/ops.md).

---

## AI

- **Chat** runs on a Gemini free-tier key, capped so it cannot run up a bill: 6 a minute and 5 a day per visitor,
  25 a day for the whole site. When the cap is hit or the model fails, the suggestion chips still answer from code.
- **AI render** ("Make it real" in the Real-life view) needs a paid image model, so on the live site it shows "the
  image service needs credit". Street View, the 3D views, the checks and AR still work. Caps: 3 per 10 minutes and 5 a
  day per visitor, 50 a day for the site.
- **Vertex AI** is wired (`AI_PROVIDER=vertex`) and ready for when a billed Google Cloud project is attached.

## Local and open models (tested locally, not deployed)

These ran on an M1 Pro MacBook (16 GB) with no cloud model. Full details are in [docs/local-ai.md](docs/local-ai.md).

- **Chat LLM:** `mlx-community/Qwen3-4B-Instruct-2507-4bit` (Apache 2.0), served by mlx-lm, given the app's own
  prompt, engine context and tools, scored on the 50-case chat eval.
- **Diffusion:** `stabilityai/sd-turbo` (Stability AI Community License, free under USD 1M revenue) plus
  `thibaud/controlnet-sd21-canny-diffusers` (research use). It turns a Map 3D capture into a photoreal concept and
  keeps the massing.

| Chat answerer | Fact recall | Citation recall | No made-up number | Median / p90 latency |
|---|---|---|---|---|
| Rules only | 98% | 97% | 100% | 0.003 s / 0.011 s |
| Qwen3 4B, local | 91% | 74% | 100% (0 of 208 ungrounded) | 6.3 s / 40.4 s |
| Gemini 3.5 Flash Lite (Vertex) | not run: no paid billing | | | |

The local model never made up a number, but it cites less (4 citations used ids that are not rules) and missed 6 of
50 safety phrases. The rules-only answers are written for these same questions, so they are a ceiling, not a peer.

Renders take about 1.8 s per image (512 px, 4 steps): condo 1.81 s, hotel 1.82 s, office 1.75 s. Left is the Plotline
Map 3D capture, right is the local render.

| Condo | Hotel | Office |
|---|---|---|
| ![Condo render](docs/local-ai/condo-pair.jpg) | ![Hotel render](docs/local-ai/hotel-pair.jpg) | ![Office render](docs/local-ai/office-pair.jpg) |

**Why not on the server:** the production EC2 has 412 MB of RAM. The LLM needs 2.3 GB of weights plus its cache, and
diffusion needs 4.7 GB of GPU memory. Serving them needs one 24 GB GPU box with a render queue.

---

## Limits

- **Not legal advice.** A first look before paying an architect. Confirm with the district office and a licensed
  architect or engineer.
- **One zone.** ย.8 under the 2013 Bangkok City Plan. The draft 4th revision is not in force and not modelled.
- **Building law is "secondary" confidence.** 20 of 28 rules were checked only against a consolidated third-party
  copy. The EIA threshold is unverified against the notice itself.
- **Road widths are mostly estimates.** 93% of roads in the demo area have no width in OSM, so the width comes from
  the road class, is labelled as estimated and can be edited. The law means legal right-of-way, which only an official
  survey gives.
- **Building heights are estimates** outside a few OSM-tagged buildings: Google Open Buildings 2.5D (2023), checked
  against 44 OSM-levelled buildings (correlation 0.92).
- **Detailed data covers a 2 x 2 km demo area** (Phaya Thai / Samsen Nai). Elsewhere the basemap has footprints but
  few heights.
- **Open land is "looks open in OpenStreetMap"**, not a listing. Check on site.
- **Manual checks remain**: whether the frontage road connects to another 10 m road, airport height limits, and how
  mixed unit sizes count for parking.

Every assumption and judgment call: [DECISIONS.md](DECISIONS.md).
