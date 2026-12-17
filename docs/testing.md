# Testing

End-to-end tests use Playwright against a running build. Unit tests (engine, rules, geometry) live in `tests/unit` and run with `pnpm test`.

## Run

```bash
# one time: the headless browser goes into node_modules, not the system
PLAYWRIGHT_BROWSERS_PATH=0 pnpm exec playwright install chromium --only-shell

# local production build (builds and starts on port 3100); NEXT_PUBLIC_CHAT=1 turns the chat dock on
NEXT_PUBLIC_CHAT=1 PLAYWRIGHT_BROWSERS_PATH=0 pnpm test:e2e

# the live site (starts nothing locally)
PLAYWRIGHT_BROWSERS_PATH=0 SMOKE_URL=https://plotline.sushank.dev pnpm test:e2e
```

Playwright reuses whatever is already listening on port 3100, so stop an old local server before a run or you will test stale code. The live site no longer refuses script files (fixed 17 Dec); the helpers still print any 429 URL they see. For a real frame count run `E2E_PERF=1 pnpm exec playwright test stress --workers=1`; in a shared run the stress tests only catch a freeze.

## What is covered

| File | What it checks |
| --- | --- |
| `smoke.spec.ts` | health answers, sample plot gives two designs with no console errors |
| `core-flow.spec.ts` | sample plot: the answer card, two designs with Fits or Fails, Checks tab rows, floor table adds up to the total, FAR is total over plot area, nothing above the legal limit; type switch changes the answer |
| `presets.spec.ts` | every preset loads from a share link; narrow soi under 23 m; wide road reaches FAR 6; tiny plot says no buildable area; office capped at 2,000 sqm on a 12.5 m road; corner plot shows two roads and the wider-road rule |
| `drawing.spec.ts` | draw a square and an L with real pointer clicks; fewer than 3 corners; drag a corner and the numbers change with no reload; bow tie by drawing and by dragging; clear and redraw; clockwise and counter-clockwise; very thin plot; collinear corners |
| `rules-and-roads.spec.ts` | side setback off shows the ignored banner and grows the envelope; road width 8 m; road width 0, 8, 12.5, 500, empty, -5, 1e2; unmark the road edge; toggles survive a type switch |
| `share-and-mobile.spec.ts` | share link round trip; junk `?p` values; 390 x 844 bottom sheet tabs and no sideways scroll |
| `types-and-chat.spec.ts` | type picker lists five types with Fits or Blocked and each loads; hotel, mixed-use and serviced-apartment links survive a reload; chat dock (cards, answer, close, and "Make a 1 rai plot here" then Make it); Real-life view opens on Street; client report sections 1 to 4 and 3b; report with no plot |
| `api.spec.ts` | `/api/health`; `/api/ar` gives a GLB for every design and scale, 400 for junk |
| `stress.spec.ts` | 10 s of corner drags and road edits, and 10 s of type, design and rule toggles: no console errors, frame times measured with `requestAnimationFrame` |

`helpers.ts` holds the shared pieces. Two are worth knowing:

- The drawing tool only starts after the map style has loaded. Clicking sooner is ignored, so `mapHandle` waits for it.
- The details (Checks, Rules, Permits) are tabs under the answer and closed at first; `openTab` opens one without closing it again. The building type is a dropdown (`chooseType`), and a road width field sits behind the Edit button (`setRoadWidth`).
- `readDesigns` clicks each design to read its floor area from the answer card, then selects the first again.
- A plot over a road or water is blocked and its answer is disabled, so drawn plots are drawn zoomed in, about one rai.
- To drag a corner the test needs its pixel position. `mapHandle` finds the MapLibre map through React's internal fibers and stores it on `window.__map`. This is test-only and may need a fix if the map component changes shape.

## What broke

Found while writing the suite, 17 Dec:

1. **A road edge index outside the plot crashed the page.** A `?p=` link with a road on edge 99 of a 3-corner plot showed the Next error screen. Fixed on `build` (crafted links are now dropped or rejected); the `junk ?p` cases cover it.
2. **Coordinates far outside Bangkok crashed the page.** A ring at 1e9 degrees threw in the map layers. Fixed the same way.
3. **A zero-area plot was accepted with no explanation.** Now it says the corners lie on one line.
4. **Switching off the front or side setback can change nothing.** On a high-rise plot the 6 m clearance rule is stricter, so the switch has no visible effect and the row still says "Ignored by you". Not a bug in the numbers, but it can look like the switch is broken. The test uses the narrow soi plot, where the side setback grows the envelope from 8,296 to 9,036 sqm.
5. **Frame stalls while dragging a corner.** In headless Chrome (software drawing) 10 s of corner drags gave 4 to 5 frames over 200 ms, the longest 430 to 570 ms, about 12 frames a second. Toggling type, design and rules gave 0 to 1 over 200 ms. A real GPU will be better, so this needs a check in a real browser.
6. **Very long links get a proxy error page.** A `?p` code over about 4,000 characters gets a plain nginx 414 page on the live site instead of the app. Harmless.
7. **The live rate limiter refuses script files during a normal page load.** With 3 parallel browsers, about 10 files under `/_next/static/` (and the two fonts) got a 429, and the page never came alive: the server HTML shows but nothing responds, and a share link shows the empty state. Static files should be outside the limit. The helpers print each refused URL. Fixed in the nginx config; a 3 worker live run now sees none.

Test problems that were mine, kept here so they are not repeated:

- Clicking the map before the style has loaded does nothing, because the drawing tool starts late.
- The legend panel at the bottom left grew and covered clicks. Corners are now drawn in the upper right of the map.
- Numbers roll when they change, so reading them straight after an edit can give two values glued together. `readCards` waits for them to settle.
- The address bar is written about half a second after an edit. Wait for it before copying the link.

Things that behaved well: no console errors on any preset, drawing, road width edit (0, empty, -5, 500) or share link round trip; the bow tie shows "The plot outline crosses itself" and dims the last good result; `/api/ar` rejects every malformed query with 400.

Odd but probably intended: the tower with podium on a very large plot on a 6 m road gets 1 floor and the same 9,998 sqm as the slab, so a plan size cap seems to be at work. Worth a look by whoever owns the design rules.

## Last result

17 Dec, merged build: local production build 65 of 65 pass with chat on; live 63 pass, 1 skipped (a very long link the proxy refuses), 2 timing failures under 3 parallel workers that pass when run alone (phone map load, frame stalls). Zero 429s on live.
