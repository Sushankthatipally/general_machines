---
title: Bangkok Plot Feasibility Tool - Plan
type: feat
date: 2026-12-17
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-plan-bootstrap
execution: code
---

# Bangkok Plot Feasibility Tool - Plan

---

## Goal Capsule

- **Objective:** A Bangkok developer draws their plot on a real map, picks the road it faces and a building type, and immediately sees which rules apply, the 3D space a building may legally fill among the real neighbouring buildings, and at least two concept designs that fit, each with a pass/fail checklist whose numbers add up.
- **Means:** A pure TypeScript rules and geometry engine for one zone (ย.8 under the 2013 Bangkok plan, KTD1) that turns every rule into a height-dependent setback per plot edge (KTD3), rendered live on a MapLibre map with a three.js layer (KTD6) over preprocessed site data (KTD7).
- **Authority:** Sushank decides scope, deploys, pushes and submits. The controller (main Claude session) owns this plan, verifies every teammate commit and asks for fixes. Where this plan and the brief (`BRIEF.md`) disagree, the brief wins.
- **Execution profile:** One integration branch (`build`), no PRs. Each builder teammate works in its own git worktree under `.worktrees/<name>` on its own branch and commits there; the controller reviews each commit, runs the gates, and merges into `build` (KTD11). Pushes and deploys only with Sushank's explicit yes.
- **Stop conditions:**
  - 2026-12-17 night: first deploy of the U1 skeleton with the stub engine.
  - 2026-12-18 13:00 IST: two designs must pass end to end on the live build. If not, cut corner-plot handling and lofted rendering, and spend the rest on accuracy and polish.
  - 2026-12-18 evening: first valid `submit_application` with working links (resubmits allowed until the deadline).
  - 2026-12-19 11:00 IST: feature freeze. Only fixes, docs and submission after this.
  - Deadline 2026-12-19 15:13 IST. Target submission by 12:30 IST.
- **Who finishes:** The controller ships the code and deploy. Sushank writes the one-pager and setup answers in his own words and approves the submission.

---

## Product Contract

### Summary

Build a browser tool for one Bangkok zone (ย.8, high-density residential) that takes any plot shape drawn on a real map, the road it faces and a building type, and shows the applicable rules, the legal 3D envelope on the real site, and two or three concept massings that fit, each with a pass/fail checklist. Everything recomputes live as the inputs change.

### Problem Frame

Before paying an architect, a developer wants to know how big and how tall they can build. In Bangkok that answer is spread across the city plan (ผังเมืองรวม กทม. 2556), national building regulations (กฎกระทรวง 33 and 55) and Bangkok's own building ordinance (ข้อบัญญัติ กทม. 2544), mostly only in Thai. The rules interact: floor area ratio caps total floor area, open space ratio caps the footprint, setbacks depend on road width and building height, and height itself is limited by the width of the road in front. Getting a quick, trustworthy picture today means hiring someone who already knows all of this.

The reviewers will try to break the tool, so correctness on odd plot shapes and narrow roads matters as much as the 3D view.

### Requirements

**Inputs**
- R1. The user draws a plot of any simple polygon shape on a real Bangkok map and can edit its vertices afterwards. The map opens on the demo area; outside it the tool still works on city-wide basemap buildings (KTD7).
- R2. The user marks which plot edge (or edges) faces a public road, and the road width is filled from site data where known, with a manual override.
- R3. The user picks a building type. Condominium (อาคารชุด / อาคารอยู่อาศัยรวม) is fully supported; a second type is added only if time allows (see Key Decision "Condo first").
- R4. The zone is ย.8. If the plot lies outside the known ย.8 area, the tool says so and still computes with ย.8 rules.

**Rules and envelope**
- R5. The tool lists every applicable rule with its value, its source clause, and what it does to the envelope or the checklist.
- R6. The envelope follows the plot's real outline, and switching an individual rule off or on visibly changes it.
- R7. The envelope respects height limits that vary across the plot, such as the road-width height rule, not just a single cap.

**Designs**
- R8. The tool generates at least two concept designs that fit inside the envelope.
- R9. Each design has a pass/fail checklist covering every rule from R5 that applies to it.
- R10. Floor areas add up: per-floor areas sum to the stated total, and the total divided by plot area equals the stated FAR.

**Site and experience**
- R11. The plot sits in 3D among the real surrounding buildings and roads, with estimated heights marked as estimates.
- R12. Changing the plot, road or building type updates every output live, without reload.
- R13. It runs smoothly on a normal laptop and looks client-ready.
- R14. It is reachable at a public URL with no login, and the code is in a public repo with a README and `DECISIONS.md`.

### Key Decisions

- **One zone, ย.8 under the 2013 plan in force.** Condos are its intended use and its numbers are confirmed from the Gazette text. Governs R4, R5. (session-settled: user-approved — chosen over a commercial zone such as พ.3: it adds commercial rules a condo does not need)
- **Condo first, second type only if time allows.** Governs R3. (session-settled: user-approved — chosen over three thin building types)
- **Designs are generated massings, not architecture.** Governs R8. (session-settled: user-approved — chosen over hand-modelled designs)
- **Accuracy before polish.** Geometry and rules get unit tests with real numbers before UI polish. Governs R6, R7, R10. (session-settled: user-approved — chosen over polishing the 3D view first)

### Acceptance Examples

- AE1. Covers R5, R10. **Given** a 40 m × 40 m plot (1,600 sqm, 1 rai) facing a 30 m road, building type condo. **Then** max floor area is 9,600 sqm (FAR 6), required open space is at least 480 sqm by zoning and 480 sqm by the 30%-of-plot rule, and at least 240 sqm of it must be permeable.
- AE2. Covers R7. **Given** the same plot facing an 8 m road. **Then** a high-rise (23 m or taller) fails the frontage rule (road under 10 m), and the envelope and every design stay under 23 m.
- AE3. Covers R6. **Given** an L-shaped plot. **Then** the envelope stays inside the L at every height, including the inner corner, and no slice spills outside the plot.
- AE4. Covers R6. **Given** any plot, **when** the user switches off the side setback rule, **then** the envelope visibly grows at the sides and the checklist marks that rule as ignored.
- AE6. Covers R5, R10. **Given** the 1 rai plot and a design of 8,000 sqm. **Then** zoning open space is 400 sqm (5% of 8,000) and the building-law open space is 480 sqm (30% of plot); the checklist shows both and marks the 480 sqm row as binding.
- AE7. Covers R7. **Given** a trapezoid plot that widens away from a 20 m road edge. **Then** the height limit at the back corner is 2 × (perpendicular distance to the road line + W), not the distance to the edge's endpoint.
- AE8. Covers R7, R9. **Given** a 40 × 40 m plot on a 30 m road, high-rise regime. **Then** the ground-level slice is 28 × 28 m (784 sqm), because the 6 m clearance applies to the whole high-rise building.
- AE5. Covers R12. **Given** a drawn plot, **when** the user drags a vertex, **then** the envelope, rules, designs and numbers update while dragging or on release, with no page reload.

### Scope Boundaries

- Only ย.8. Other zones, zone lookup by address, and the 4th-revision draft plan are out.
- Not legal advice. The tool states its sources and assumptions, not approval.
- No interiors, unit layouts, structure, cost or sales maths.
- No accounts, saving or sharing projects. The plot can be encoded in the URL only if it is nearly free.
- Not considered: fire lane geometry inside the plot, parking layout geometry (parking is a count check only), and airport height overlays beyond a warning.

#### Deferred to Follow-Up Work

- FAR bonuses (up to 20% in the 2556 plan). Sources disagree on two of the five bonus formulas.
- Photoreal 3D (Google Photorealistic 3D Tiles).
- Thai language UI.

### Open Questions

- **Commit to office as the second building type (blocking R3 behaviour).** The brief says changing the building type must update everything, which needs more than one type. The Gazette already gives office limits for ย.8 (clause 15(12): over 1,000 sqm needs a 12 m road, over 2,000 needs 16 m, over 5,000 needs 30 m or 500 m from a station; up to 10,000 sqm), and open space is 10% instead of 30%. This changes the approved "condo first" decision, so it is Sushank's call. Recommended: yes.
- **Bring corner plots into scope.** Corner plots are a likely reviewer test, and without MR55 clauses 45 and 46 a 4 m soi beside a 30 m road caps the tower far too low. Recommended: yes, behind the 13:00 gate.
- **Deferred to the rules verifier:** whether MR33 clause 4's 6 m clearance also applies to very large buildings (10,000 sqm or more) under 23 m. If it does, those use the high-rise envelope.

### Sources

- `BRIEF.md` (assignment brief).
- `docs/research/01-bangkok-zoning.md`, `docs/research/02-building-control-rules.md`, `docs/research/03-site-data-and-stack.md` (research reports).
- `docs/research/sources/gazette/bkk-plan-2556.txt` (Gazette text of the 2556 plan; ย.8 is clause 15).

---

## Planning Contract

### Key Technical Decisions

- KTD1. **ย.8 rules as data, one file.** Each rule is a record: id, Thai and English name, value, source clause and URL, confidence, and which check or envelope edge it drives. Confirmed from the Gazette for ย.8 (clause 15): FAR 6:1; open space at least 5% of total floor area, never below the building-law minimum; at least 50% of open space permeable. The UI reads the same records, so R5's list cannot drift from the engine.
- KTD2. **Stricter of national and Bangkok rules.** Where กฎกระทรวง 55 / 33 and ข้อบัญญัติ กทม. 2544 differ (for example open space as 30% of plot versus 30% of the largest floor), the tool applies the stricter one and shows both. This is an assumption, written in `DECISIONS.md`.
- KTD3. **Two envelope regimes, built from height-dependent setbacks.** Every envelope rule reduces to "at height h, stay at least d from this line". The floor plate at height h is the plot minus the restricted strips.
  - **Low-rise regime (top under 23 m):** side and rear edges are segment buffers of 2 m up to 9 m and 3 m from 9 to 23 m. Road edges get the MR55 clause 41 setback.
  - **High-rise regime (23 m and up):** 6 m from every boundary and road at every height, from the ground up, because MR33 clause 4 applies to the whole building. Offered only when the MR33 frontage test passes (KTD13).
  - **Road edges in both regimes:** the setback and the road-width height rule (h ≤ 2 × (distance to the road's far boundary), rearranged as d ≥ h/2 − W) are bands along the road line, extended past the edge's endpoints and clipped to the plot. They are not segment buffers, which under-restrict trapezoids and flag lots. Consecutive near-collinear road edges merge into one frontage.
  - **Corner plots:** a plot with two road edges applies MR55 clauses 45 and 46. Within 60 m of the wider road, only the wider road's height plane applies; both front setbacks still apply. This is pending Sushank's decision (Open Questions).
  - **Slicing:** `sliceAt(h)` gives the exact plate at any height. The envelope stores slices at 1 m steps plus every breakpoint (9 m, 23 m, 2H transitions). It stops when the plate area falls below 50 sqm, or at 2 × (W + plot depth).
- KTD4. **Local metric frame.** Geometry runs in metres on a local tangent plane centred on the plot centroid (equirectangular). At plot scale the error is well under 0.1%, and it needs no projection library. Results convert back to lng/lat only for rendering.
- KTD5. **Clipper2 for offsets and boolean ops.** Integer coordinates at millimetre scale, used for edge buffers, unions and differences. Buffers use round joins and caps with an explicit arc tolerance. Input polygons are normalised to counter-clockwise winding, with duplicate and collinear vertices removed. Turf is used only for map-side helpers (area display, nearest road). The exact npm package is confirmed at install time (`clipper2-ts` or `clipper2-wasm`).
- KTD6. **MapLibre GL with OpenFreeMap tiles. Envelope first as stacked extrusion slices, three.js as polish.** MapLibre extrudes the real buildings natively. The envelope ships first as stacked `fill-extrusion` slices at 0.5 to 1 m steps, which handle concave plates that split into several pieces and avoid depth-ordering problems between three.js and MapLibre. A three.js custom layer for a smooth lofted envelope and design massings comes after the 13:00 gate. Plot drawing uses Terra Draw with its MapLibre adapter, in a top-down camera while drawing.
- KTD7. **City-wide basemap buildings, enriched demo area.** OpenFreeMap building extrusions show everywhere, styled as estimated. A one-time script builds GeoJSON for one ย.8 demo area of about 2 × 2 km with better heights (KTD8) and road widths. Inside that area the enriched layer replaces the basemap one. Buildings intersecting the drawn plot are hidden. The app never calls Overpass at runtime. The ย.8 boundary search is time-boxed to 2 hours (try the BMA server via a Thai VPN, then mirrors), then hand-traced from the plan map.
- KTD8. **Height priority.** OSM `height`, then `building:levels` × 3 m, then a default per building class. Each building records which one was used. Estimated buildings render paler. Satellite heights (Open Buildings 2.5D) are a stretch goal.
- KTD9. **Two designs guaranteed, plus an envelope reference.** Each design picks a regime (KTD3) and is clipped to that regime's `sliceAt` at each floor's base and top (3.2 m floor to floor).
  - (A) Tower with podium: in the high-rise regime the podium also keeps the 6 m ring.
  - (B) Slab: a bar along the plot's long axis.
  - (C) Envelope reference: each floor takes the full slice, shown for comparison. It is not counted as a design.
  
  Every design is capped by three limits. Its footprint stays within what the open-space rules allow, using the stricter of zoning and the 30%-of-plot rule. Its total floor area stays within the FAR cap. It also stays within the MR33 size limit for its road: under 10,000 sqm without a 12 m frontage on a road of 10 m or more, and at most 30,000 sqm unless that road is 18 m or more.
- KTD10. **Main-thread pure functions, memoised.** Target under 30 ms per full recompute. Move to a Web Worker only if measured slower on a realistic plot.
- KTD11. **Team in tmux, file ownership, controller verifies.** (session-settled: user-directed — chosen over one agent doing everything: parallel builders with a verifier catch more and go faster.) The controller owns shared contracts, dependencies and the `build` branch. The backend teammate owns the engine, the UI teammate owns the app, and the data teammate owns the site data. Each builder works in its own worktree and branch (`.worktrees/<name>`, gitignored) so commits and builds never collide. The controller merges into `build` after the gates pass. Each worktree runs its own dev server on its own port. Sonnet runs the data, research-verification and testing roles; Opus runs the UI and backend builders. Teammates run as named agents in tmux panes in Sushank's window.
- KTD12. **Deploy on Vercel early.** Each deploy waits for Sushank's yes. (session-settled: user-approved — chosen over AWS Amplify: faster for a Next.js app)
- KTD13. **Frontage and size tests gate the high-rise regime.** A high-rise or a 10,000 sqm+ building needs a road edge of at least 12 m on a road of at least 10 m, and 18 m above 30,000 sqm. "Connects to another public road of 10 m or more" cannot be checked from map data, so it shows as a manual check.
- KTD14. **Road width means right-of-way.** The rules use เขตทาง, which includes footpaths, while OSM `width` is kerb to kerb. Estimates add a footpath allowance, the field is labelled "right-of-way incl. footpaths", and the source is shown beside it.
- KTD15. **Unit count from two stated assumptions.** Parking (1 space per unit in Bangkok for units of 60 sqm or more) and the EIA flag (80 units or 4,000 sqm) need a unit count. Condo defaults are an average unit of 35 sqm and a 75% net-to-gross ratio, both editable and logged in `DECISIONS.md`. Parking floor area is reported as an estimate inside the total, not laid out.
- KTD16. **Display rounding.** Per-floor areas show whole square metres, and the total is the sum of the displayed values, so the table always adds up.

### High-Level Technical Design

```mermaid
flowchart TB
  IN[Inputs: plot polygon, road edges and widths, building type] --> PROJ[Local metric frame KTD4]
  PROJ --> RULES[Rules for ya-8 KTD1 KTD2]
  RULES --> ENV[Envelope slices KTD3]
  ENV --> DES[Design generator KTD9]
  RULES --> CHK[Checklist per design]
  DES --> CHK
  ENV --> R3D[three.js layer]
  DES --> R3D
  SITE[Static site data KTD7] --> MAP[MapLibre map and buildings]
  R3D --> MAP
  CHK --> PANEL[Rules, designs, floor area panels]
```

The engine is a pure function: `(plot, roads, buildingType, ruleToggles) -> { rules, envelope, designs, checks }`. This is directional, not a signature. The UI holds the inputs in one store and recomputes on change.

### Assumptions

- The ย.8 boundary may not be obtainable. The BMA ArcGIS server resets connections from outside Thailand. If no other copy is found, the demo area is chosen from a published plan map and documented, and R4's warning is driven by a hand-drawn outline.
- Road widths are mostly estimated from lanes or road class (KTD14). Users must be able to override them (R2).
- "50% of open space permeable" is applied to the required open space, not to whatever extra a design leaves. Logged in `DECISIONS.md`.
- On a high-rise, the 6 m ring is mostly fire-access road, so planting space may be tight. The checklist shows "permeable area: not checked against fire road" rather than claiming a pass.

### Risks

| Risk | Mitigation |
|---|---|
| The sloped envelope looks jagged as slices | Fine slices first (KTD6); three.js lofting only after the 13:00 gate |
| Clipper2 JS port is immature | Wrap it behind one geometry module so it can be swapped for `polygon-clipping` plus our own strip buffers |
| Bangkok buildings look flat (few heights) | KTD8 heights and an honest "estimated" style |
| A secondary source number is wrong | A Sonnet research teammate checks every rule against the Gazette or law text and fills in confidence |

---

## Output Structure

```text
src/
  app/                      Next.js app (UI teammate)
  components/               panels, map, scene (UI teammate)
  lib/
    types.ts                shared contracts (controller)
    geometry/               local frame, buffers, slices (backend)
    rules/                  ya-8 rule records and evaluation (backend)
    design/                 design generator and checklist (backend)
    engine.ts               single entry point (backend)
public/data/                site data GeoJSON (data teammate)
scripts/data/               data build scripts (data teammate)
tests/unit/                 vitest (backend)
tests/e2e/                  Playwright (tester)
docs/                       plans, research, sources
DECISIONS.md, README.md
```

---

## Implementation Units

### U1. Scaffold, shared contracts and stub engine

- **Goal:** A running, deployable Next.js app with every planned dependency, the shared types, and a stub engine with fixture output, so the UI teammate can build against real shapes before the engine exists.
- **Requirements:** R12, R14.
- **Dependencies:** none.
- **Owner:** controller.
- **Files:** `package.json`, `.npmrc`, `src/lib/types.ts`, `src/lib/engine.ts` (stub), `src/lib/fixtures/*`, `src/app/page.tsx` (placeholder), `vitest.config.ts`, `playwright.config.ts`, `DECISIONS.md`, `README.md`.
- **Approach:**
  1. Scaffold Next.js (App Router, TypeScript, Tailwind) with pnpm, non-interactive, with the pnpm store inside the repo (`.npmrc`, gitignored store).
  2. Install MapLibre, three, Terra Draw and its adapter, the Clipper2 port, Turf helpers, vitest, Playwright.
  3. Write `src/lib/types.ts`: plot, road edge (with width and width source), building type, rule record, rule result, regime, envelope slice, design, floor, check.
  4. Stub `engine.ts` to return a hand-made result for a fixture plot, matching the types. The backend teammate replaces the internals; the signature stays.
  5. Create a worktree and branch per builder teammate under `.worktrees/`.
- **Test expectation:** none, scaffolding. Proved by `pnpm build` and `pnpm test` passing.
- **Verification:** the app builds, serves a placeholder page, and the stub engine's fixture type-checks.

### U2. Geometry core

- **Goal:** Metres-based plot geometry: local frame, edge buffers, slice at height, area.
- **Requirements:** R6, R7, R10.
- **Dependencies:** U1.
- **Owner:** backend.
- **Files:** `src/lib/geometry/*.ts`, `tests/unit/geometry.test.ts`.
- **Approach:** KTD3, KTD4, KTD5. Validate the input polygon (simple, at least 3 vertices, positive area) and return a typed error otherwise.
- **Execution note:** test-first with hand-computed numbers.
- **Test scenarios:**
  - A 40 × 40 m square with 3 m on all edges gives a 34 × 34 m slice (1,156 sqm).
  - The same square with 6 m on one edge and 2 m on the others gives 32 × 36 m.
  - An L-shape with 2 m on all edges gives a slice fully inside the L, with area matching a hand calculation that includes the round inner corner (r²(1 − π/4) ≈ 0.86 sqm at 2 m).
  - Clockwise input, duplicate vertices and collinear vertices give the same slice as the cleaned counter-clockwise polygon.
  - A road-edge band on a trapezoid widening away from the road restricts the back corners by perpendicular distance to the road line (AE7).
  - A plot so narrow that the setbacks consume it returns an empty slice, not an error.
  - A self-intersecting polygon returns a validation error.
  - Lng/lat round trip through the local frame stays within 1 cm.
- **Verification:** all scenarios pass. An area in sqm matches Turf area within 0.5%.

### U3. Rules engine for ย.8

- **Goal:** Rule records and an evaluator that returns applicable rules and the per-edge d_i(h) functions for the envelope.
- **Requirements:** R5, R6, R7.
- **Dependencies:** U1, U2.
- **Owner:** backend.
- **Files:** `src/lib/rules/y8.ts`, `src/lib/rules/evaluate.ts`, `src/lib/engine.ts`, `tests/unit/rules.test.ts`.
- **Approach:**
  1. Encode the rules from `docs/research/` per KTD1, each with source and confidence.
  2. Cover: FAR, OSR with permeable share, front setback by road width (MR55 clause 41), the road-width height rule (MR55 clause 44), side and rear by height, the high-rise regime and frontage (MR33, KTD3, KTD13), 30% open space (KTD2), parking and EIA from the unit-count assumptions (KTD15).
  3. Return both regimes' envelopes, with the high-rise one marked unavailable and the reason when frontage fails.
  4. Only envelope-shaping rules can be toggled off (the setbacks and the height rule); FAR, open space and parking stay on as checks.
- **Test scenarios:**
  - Covers AE1. A 1,600 sqm plot on a 30 m road gives a 9,600 sqm max floor area and at least 480 sqm open space.
  - Covers AE2. An 8 m road marks high-rise as not allowed, and the envelope top stays below 23 m.
  - A 6 m road gives a condo front setback of 6 m from the road centreline, so 3 m from the plot edge.
  - A 15 m road gives a front setback of 1.5 m from the boundary.
  - The road-width height rule on a 10 m road with a 6 m setback caps height at 32 m at the front line and rises further back.
  - Switching off the side setback rule enlarges every slice.
  - Covers AE8. A 40 × 40 m plot on a 30 m road in the high-rise regime gives a 784 sqm ground slice.
  - Covers AE6. An 8,000 sqm design on 1 rai needs 480 sqm open space, with the building-law row marked binding.
  - A 10 m road edge only 11 m long fails frontage, so the high-rise regime is unavailable with that reason.
- **Verification:** scenarios pass. Every rule record has a source clause.

### U4. Design generator and checklist

- **Goal:** Two or three massings per plot, with per-floor areas and a pass/fail checklist.
- **Requirements:** R8, R9, R10.
- **Dependencies:** U3.
- **Owner:** backend.
- **Files:** `src/lib/design/*.ts`, `tests/unit/design.test.ts`.
- **Approach:** KTD9. Each design picks a regime and is clipped with `sliceAt` at each floor's base and top. Stop adding floors at the first of these: the FAR cap, the MR33 size limit, or an empty slice. The footprint is capped by the open-space rules. The envelope reference (C) is returned separately and not counted. The checklist evaluates each rule from U3 against the design and shows the margin, for example "8,950 of 9,600 sqm", and unit counts per KTD15.
- **Test scenarios:**
  - Covers AE1. Every design on the 1 rai plot has total floor area at most 9,600 sqm, and the sum of floors equals the stated total.
  - Footprint coverage never exceeds what open space allows.
  - On an 8 m road no design exceeds 23 m.
  - On an L-shaped plot no floor lies outside its envelope slice.
  - A plot too small for any floor returns designs marked failing with a clear reason, not a crash.
  - A 3,200 sqm plot on an 8 m road gives designs under 10,000 sqm that pass the frontage check.
  - Design A in the high-rise regime keeps its podium 6 m from every boundary.
  - Displayed per-floor areas sum exactly to the displayed total (KTD16).
- **Verification:** scenarios pass. A full recompute for a 20-vertex plot runs under 30 ms in a vitest benchmark.

### U5. Site data for the demo area

- **Goal:** Real buildings, roads and zone outline for one ย.8 demo area, as static files.
- **Requirements:** R2, R4, R11.
- **Dependencies:** U1.
- **Owner:** data teammate (Sonnet).
- **Files:** `scripts/data/*`, `public/data/buildings.geojson`, `public/data/roads.geojson`, `public/data/zone-y8.geojson`, `docs/research/04-site-data.md`.
- **Approach:**
  1. Find a ย.8 area, time-boxed to 2 hours: the BMA zoning layer via a Thai VPN if Sushank turns one on, then mirrors, then a hand trace from the published plan map.
  2. Pick an area of about 2 × 2 km with condo activity.
  3. Pull OSM or Overture buildings and roads for it once.
  4. Apply KTD8 heights and estimate road widths from `width`, then `lanes`, then road class, recording the source of each.
  5. Keep files small enough to load fast; simplify or tile if over about 5 MB.
- **Test expectation:** a script check that every building has a height and `height_source`, and every road has a width and `width_source`.
- **Verification:** files load in the app, and the data doc states the source and licence of each file.

### U6. Map, drawing and 3D layer

- **Goal:** A 3D map of Bangkok where the user draws and edits a plot, picks road edges, and sees the envelope and designs among the real buildings.
- **Requirements:** R1, R2, R4, R6, R11, R13.
- **Dependencies:** U1 (stub engine), later U3/U4 outputs through `src/lib/engine.ts`, U5 data.
- **Owner:** UI teammate.
- **Files:** `src/components/map/*`, `src/components/scene/*`.
- **Approach:**
  1. Basemap and buildings per KTD6 and KTD7: OpenFreeMap extrusions everywhere, the enriched demo layer inside the demo box, buildings intersecting the plot hidden. The map opens on the demo area, with the ย.8 outline dashed.
  2. Drawing: a "Draw plot" button. Click to add vertices; double-click or click the first vertex to finish. Drag a vertex to move it, click a midpoint to add one, select and press Delete to remove one (minimum 3). Esc cancels, and "Clear plot" resets. The camera goes top-down while drawing.
  3. Road edges: after drawing, the edge nearest a mapped road is pre-picked. Clicking an edge toggles it as a road edge, shown bold and listed in the inputs panel with its own width field (prefilled, editable, source label). With no road within 30 m, the width field is empty and asks for input.
  4. Envelope as stacked extrusion slices (KTD6), translucent. The selected design is solid. A faint full-rules outline shows whenever a rule is switched off.
  5. Legend (mapped vs estimated height, envelope, design), layer toggles for envelope and neighbours, a building tooltip with height and its source, and a "Top view / Reset camera" control.
  6. Live recompute while dragging, throttled to the KTD10 budget.
- **Test scenarios:** covered by U8 e2e tests (drawing, editing, edge picking, outside-zone, outside-demo-area).
- **Verification:** in Chrome, draw an L-shaped plot, see the envelope among real buildings, orbit the camera, at least 30 fps while dragging a vertex.

### U7. Panels and live wiring

- **Goal:** The inputs, headline numbers, design cards with checklists, rules list and floor-area tables, all live and readable.
- **Requirements:** R3, R4, R5, R8, R9, R10, R12, R13.
- **Dependencies:** U6, U3, U4.
- **Owner:** UI teammate.
- **Files:** `src/components/panels/*`, `src/app/page.tsx`, `src/lib/store.ts`.
- **Approach:**
  1. One store holds the inputs. Outputs are derived by `engine.ts` and memoised (KTD10).
  2. Layout: a full-viewport map, a left panel for inputs and the headline (max floor area, max height, required open space, regime), and a right panel for results. Design cards come first with their pass count, then the expandable rules list and floor tables. The minimum width is 1280 px; narrower screens stack the panels under the map. Pass and fail are shown with an icon and text, not colour alone. Controls are keyboard reachable.
  3. Rule rows: Thai and English name, value, source clause link, confidence badge, a "what this does" line, and a toggle where allowed (U3). Row states are pass, fail, ignored (struck through, "ignored by you"), and needs input. When any rule is off, a banner reads "N rules ignored: results are not a legal envelope".
  4. States: no plot (guided "Draw your plot"), no road edge ("Pick the road your plot faces", road rules marked needs input), invalid polygon (bad edge red and the last valid result dimmed), empty envelope ("Setbacks leave no buildable area"), and a failing design (card stays, with the failing rule named).
  5. R4: an amber banner when the plot centroid is outside the ย.8 outline, and a softer "partly outside" note when it straddles it.
  6. Look per the `sushank-ui` skill.
- **Test scenarios:** covered by U8.
- **Verification:** AE4 and AE5 work by hand in Chrome, and each state above can be reached and reads correctly.

### U8. End-to-end tests and break-it pass

- **Goal:** Prove the core flow and try to break it as a reviewer would.
- **Requirements:** R1, R6, R10, R12, R13.
- **Dependencies:** U6, U7.
- **Owner:** tester teammate (Sonnet).
- **Files:** `tests/e2e/*.spec.ts`, `docs/testing.md`.
- **Approach:** Playwright against `pnpm dev` and the production build. Report each failure to the controller with steps to reproduce; do not fix other owners' files.
- **Test scenarios:**
  - Draw a square plot, pick a road edge, see rules, envelope and two designs.
  - Drag a vertex; numbers change, no reload.
  - Switch the road width to 8 m; high-rise checks fail and heights drop below 23 m.
  - Draw an L-shape and a very thin plot; no crash, sensible messages.
  - Try a self-intersecting plot; it is rejected with a clear message.
  - Rapid edits for 10 seconds; no console errors, no frame stalls over 200 ms.
  - Clockwise drawing, duplicate and collinear vertices, no road edge picked, road width 0 or 500, a plot straddling a road, delete and redraw.
  - A plot outside the ย.8 outline shows the banner; a plot outside the demo area still shows basemap buildings.
  - A corner plot with a 4 m soi and a 30 m road.
- **Verification:** suite green on the production build. `docs/testing.md` lists what was tried and what broke.

### U9. Deploy, README and decisions

- **Goal:** A public live link and docs a reviewer can follow.
- **Requirements:** R14.
- **Dependencies:** U1 (first deploy), then each deploy point below.
- **Owner:** controller.
- **Files:** `README.md`, `DECISIONS.md`.
- **Approach:** Deploy to Vercel after Sushank's yes at these points: the U1 skeleton (17 Dec night), the first end-to-end flow after U6 and U7, the 18 Dec 13:00 gate, and feature freeze (19 Dec 11:00). Check the link in a private window each time.
- **Test expectation:** none, deployment. Verified by opening the live URL logged out.
- **Verification:** the live URL loads the tool without login. The repo is public.

### U10. Submission

- **Goal:** A valid submission well before the deadline.
- **Requirements:** R14.
- **Dependencies:** U9.
- **Owner:** controller, with Sushank.
- **Files:** none in the repo (the doc is external).
- **Approach:**
  1. Sushank writes the one-pager, setup answers and intro in his own words; the controller only checks facts and lists gaps.
  2. Export the raw transcripts of the first sessions (this one first) and link them.
  3. Check the doc, live, repo and résumé links logged out.
  4. Make a first `submit_application` on 18 Dec evening, after Sushank's yes, and resubmit the final version by 19 Dec 12:30 IST.
- **Test expectation:** none, submission. Verified by `check_submission` returning the receipt.
- **Verification:** a receipt ID on record, with `time_left` showing it before the deadline.

---

## Verification Contract

| Gate | Command or check | When |
|---|---|---|
| Unit tests | `pnpm test` (vitest) | Every backend commit |
| Types and lint | `pnpm build` and `pnpm lint` | Every commit, run by the controller |
| End to end | `pnpm test:e2e` (Playwright) | After U6 and U7 commits |
| Live check | Controller opens the app in Chrome via DevTools, draws a plot, reads console and network | After every UI commit |
| Numbers | AE1 to AE8 reproduced in the app | Before each deploy |

---

## Definition of Done

- Every requirement R1 to R14 is met and AE1 to AE8 pass in the live app.
- `pnpm test`, `pnpm build`, `pnpm lint` and `pnpm test:e2e` pass on the final commit.
- Every rule shown in the app has a source clause and confidence.
- `DECISIONS.md` records every judgment call; `README.md` explains how to run it and its limits.
- No dead-end or experimental code from abandoned approaches is left in the repo.
- The live URL and the repo open without login.
