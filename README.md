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

## Limits

Not legal advice. See `DECISIONS.md` for every assumption.
