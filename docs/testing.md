# Testing

End-to-end tests use Playwright against a running build. Unit tests (engine, rules, geometry) live in `tests/unit` and run with `pnpm test`.

## Run

```bash
# one time: the headless browser goes into node_modules, not the system
PLAYWRIGHT_BROWSERS_PATH=0 pnpm exec playwright install chromium --only-shell

# local production build (builds and starts on port 3100)
PLAYWRIGHT_BROWSERS_PATH=0 pnpm test:e2e

# the live site (starts nothing locally)
PLAYWRIGHT_BROWSERS_PATH=0 SMOKE_URL=https://plotline.sushank.dev pnpm test:e2e
```

Use at most 2 workers against the live site. The shared rate limiter in front of it answers 429 when several browsers load the page at once, and the helpers ignore that one console message.

## What is covered

| File | What it checks |
| --- | --- |
| `smoke.spec.ts` | health answers, sample plot gives two designs with no console errors |
| `core-flow.spec.ts` | sample plot: pass counts, checklist rows, floor table adds up to the total, FAR is total over plot area, nothing above the legal maximum; office switch changes the designs |
| `presets.spec.ts` | every preset loads from a share link; narrow soi under 23 m; wide road reaches FAR 6; tiny plot says no buildable area; office capped at 2,000 sqm on a 12.5 m road; corner plot shows two roads and the wider-road rule |
| `drawing.spec.ts` | draw a square and an L with real pointer clicks; fewer than 3 corners; drag a corner and the numbers change with no reload; bow tie by drawing and by dragging; clear and redraw; clockwise and counter-clockwise; very thin plot; collinear corners |
| `rules-and-roads.spec.ts` | side setback off shows the ignored banner and grows the envelope; road width 8 m; road width 0, 8, 12.5, 500, empty, -5, 1e2; unmark the road edge; toggles survive a type switch |
| `share-and-mobile.spec.ts` | share link round trip; junk `?p` values; 390 x 844 bottom sheet tabs and no sideways scroll |
| `api.spec.ts` | `/api/health`; `/api/ar` gives a GLB for every design and scale, 400 for junk |
| `stress.spec.ts` | 10 s of corner drags and road edits, and 10 s of type, design and rule toggles: no console errors, frame times measured with `requestAnimationFrame` |

`helpers.ts` holds the shared pieces. Two are worth knowing:

- The drawing tool only starts after the map style has loaded. Clicking sooner is ignored, so `mapHandle` waits for it.
- To drag a corner the test needs its pixel position. `mapHandle` finds the MapLibre map through React's internal fibers and stores it on `window.__map`. This is test-only and may need a fix if the map component changes shape.

## What broke

Found on the live build, 17 Dec:

1. **A road edge index outside the plot crashes the page.** `?p=` with `e: [[99, 8, "manual"]]` on a 3-corner ring shows the Next error screen (`Cannot read properties of undefined (reading '1')`). `decodeInput` accepts it. Test: `junk ?p` case 7.
2. **Coordinates far outside Bangkok crash the page.** `?p=` with a ring at 1e9 degrees throws in the map layers (`Cannot add layer "gm-buildings-3d" before non-existing layer "gm-zone-line"`) and shows the error screen. Test: `junk ?p` case 6.
3. **A zero-area plot is accepted.** Three identical corners load as a 0 sqm plot with "outside the zone" as the only message. The test passes because a notice appears, but nothing says the shape is invalid.
4. **Switching off the front or side setback can change nothing.** On a high-rise plot the 6 m clearance rule is stricter, so the switch has no visible effect and the row still says "Ignored by you". The test uses the narrow soi plot, where the side setback grows the envelope from 8,296 to 9,036 sqm.
5. **Frame stalls while dragging a corner.** In headless Chrome (software drawing) 10 s of corner drags gave 4 to 5 frames over 200 ms, the longest 430 to 570 ms, about 12 frames a second. Toggling type, design and rules gave none over 200 ms. A real GPU will be better, so this needs a check in a real browser.
6. **Very long links get a proxy error page.** A `?p` code over about 4,000 characters gets a plain nginx 414 page on the live site instead of the app. Harmless, noted for completeness.

Things that behaved well: no console errors on any preset, drawing, road width edit (0, empty, -5, 500) or share link round trip; the bow tie shows "The plot outline crosses itself" and dims the last good result; `/api/ar` rejects every malformed query with 400.

Odd but probably intended: the tower with podium on a very large plot on a 6 m road gets 1 floor and the same 9,998 sqm as the slab, so a plan size cap seems to be at work. Worth a look by whoever owns the design rules.

## Tests that need the build to catch up

The two `junk ?p` cases for bugs 1 and 2 fail until `decodeInput` or the store rejects those inputs. They are real checks, not placeholders.
