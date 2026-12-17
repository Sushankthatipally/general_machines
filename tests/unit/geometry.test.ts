import { describe, expect, it } from "vitest";
import { area as turfArea, polygon as turfPolygon } from "@turf/turf";
import { makeFrame } from "@/lib/geometry/frame";
import { preparePlot } from "@/lib/geometry/plot";
import { buildPlate, shapeArea, toMulti, type Pt } from "@/lib/geometry/shape";
import { buildFrontages } from "@/lib/geometry/frontage";
import type { LngLat } from "@/lib/types";

const sq40: Pt[] = [
  { x: 0, y: 0 },
  { x: 40, y: 0 },
  { x: 40, y: 40 },
  { x: 0, y: 40 },
];

function edgesOf(ring: Pt[]): [Pt, Pt][] {
  return ring.map((p, i) => [p, ring[(i + 1) % ring.length]] as [Pt, Pt]);
}

function bbox(ring: Pt[]) {
  const xs = ring.map((p) => p.x);
  const ys = ring.map((p) => p.y);
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
}

function plotOf(ring: Pt[]) {
  const r = preparePlot(ring);
  if (!r.ok) throw new Error(r.error.message);
  return r.plot;
}

describe("local metric frame", () => {
  const ring: LngLat[] = [
    [100.56, 13.73],
    [100.5604, 13.73],
    [100.5604, 13.7304],
    [100.56, 13.7304],
  ];

  it("round trips lng/lat within 1 cm", () => {
    const f = makeFrame(ring);
    for (const p of ring) {
      const back = f.toLngLat(f.toLocal(p));
      const local = f.toLocal(p);
      const again = f.toLocal(back);
      expect(Math.hypot(local.x - again.x, local.y - again.y)).toBeLessThan(0.01);
    }
  });

  it("measures one arc second of latitude near Bangkok as about 30.73 m", () => {
    const f = makeFrame(ring);
    const a = f.toLocal([100.56, 13.73]);
    const b = f.toLocal([100.56, 13.73 + 1 / 3600]);
    expect(b.y - a.y).toBeCloseTo(30.73, 1);
  });

  it("gives an area within 0.5% of Turf (Turf uses a sphere, ours the WGS84 ellipsoid)", () => {
    const f = makeFrame(ring);
    const plot = plotOf(ring.map((p) => f.toLocal(p)));
    const t = turfArea(turfPolygon([[...ring, ring[0]]]));
    const diff = Math.abs(plot.areaSqm - t) / t;
    expect(diff).toBeLessThan(0.005);
  });
});

describe("plot validation and cleaning", () => {
  it("rejects fewer than 3 vertices", () => {
    const r = preparePlot([{ x: 0, y: 0 }, { x: 1, y: 0 }]);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.code).toBe("too-few-vertices");
  });

  it("rejects a self-intersecting bow tie and names the crossing edges", () => {
    const r = preparePlot([
      { x: 0, y: 0 },
      { x: 10, y: 10 },
      { x: 10, y: 0 },
      { x: 0, y: 10 },
    ]);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.error.code).toBe("self-intersecting");
      expect(r.error.edges).toEqual([0, 2]);
    }
  });

  it("rejects a zero-area ring", () => {
    const r = preparePlot([
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 20, y: 0 },
    ]);
    expect(r.ok).toBe(false);
  });

  it("gives the same slice for clockwise, duplicate and collinear input as for the clean ring", () => {
    const clean = plotOf(sq40);
    const messy = plotOf([
      { x: 0, y: 0 },
      { x: 0, y: 40 },
      { x: 0, y: 40 },
      { x: 20, y: 40 },
      { x: 40, y: 40 },
      { x: 40, y: 0 },
    ]);
    expect(messy.areaSqm).toBeCloseTo(1600, 6);
    expect(messy.ring.length).toBe(4);
    const a = shapeArea(buildPlate(clean, { buffers: edgesOf(sq40).map(([a, b]) => ({ a, b, depth: 3 })), bands: [] }));
    const b = shapeArea(
      buildPlate(messy, {
        buffers: edgesOf(messy.originalRing).map(([a, b]) => ({ a, b, depth: 3 })),
        bands: [],
      }),
    );
    expect(b).toBeCloseTo(a, 2);
  });
});

describe("plates from setbacks", () => {
  it("40 x 40 square with 3 m on all edges gives a 34 x 34 m slice", () => {
    const plot = plotOf(sq40);
    const s = buildPlate(plot, { buffers: edgesOf(sq40).map(([a, b]) => ({ a, b, depth: 3 })), bands: [] });
    expect(shapeArea(s)).toBeCloseTo(1156, 1);
    const multi = toMulti(s);
    expect(multi.length).toBe(1);
    const bb = bbox(multi[0][0]);
    expect(bb.minX).toBeCloseTo(3, 2);
    expect(bb.maxX).toBeCloseTo(37, 2);
  });

  it("6 m on one edge and 2 m on the others gives 32 x 36 m", () => {
    const plot = plotOf(sq40);
    const e = edgesOf(sq40);
    const s = buildPlate(plot, { buffers: e.map(([a, b], i) => ({ a, b, depth: i === 0 ? 6 : 2 })), bands: [] });
    expect(shapeArea(s)).toBeCloseTo(32 * 36, 1);
    const bb = bbox(toMulti(s)[0][0]);
    expect(bb.minY).toBeCloseTo(6, 2);
    expect(bb.maxY).toBeCloseTo(38, 2);
  });

  it("L-shape with 2 m on all edges stays inside the L and rounds the inner corner", () => {
    const L: Pt[] = [
      { x: 0, y: 0 },
      { x: 40, y: 0 },
      { x: 40, y: 20 },
      { x: 20, y: 20 },
      { x: 20, y: 40 },
      { x: 0, y: 40 },
    ];
    const plot = plotOf(L);
    const s = buildPlate(plot, { buffers: edgesOf(L).map(([a, b]) => ({ a, b, depth: 2 })), bands: [] });
    // square-cornered inset is 36 x 16 + 16 x 20 = 896; the round inner corner gives back r^2 (1 - pi/4)
    const expected = 896 + 4 * (1 - Math.PI / 4);
    expect(shapeArea(s)).toBeCloseTo(expected, 1);
    // nothing outside the L: the plate minus the plot is empty
    for (const poly of toMulti(s)) {
      for (const p of poly[0]) {
        const inLowerArm = p.x >= -1e-6 && p.x <= 40 && p.y >= -1e-6 && p.y <= 20;
        const inLeftArm = p.x >= -1e-6 && p.x <= 20 && p.y >= -1e-6 && p.y <= 40;
        expect(inLowerArm || inLeftArm).toBe(true);
      }
    }
  });

  it("a plot narrower than its setbacks gives an empty slice, not an error", () => {
    const thin: Pt[] = [
      { x: 0, y: 0 },
      { x: 40, y: 0 },
      { x: 40, y: 3.5 },
      { x: 0, y: 3.5 },
    ];
    const plot = plotOf(thin);
    const s = buildPlate(plot, { buffers: edgesOf(thin).map(([a, b]) => ({ a, b, depth: 2 })), bands: [] });
    expect(shapeArea(s)).toBe(0);
    expect(toMulti(s)).toEqual([]);
  });
});

describe("road frontages", () => {
  // Trapezoid widening away from a road along its bottom edge (road on the y < 0 side).
  const trap: Pt[] = [
    { x: 0, y: 0 },
    { x: 20, y: 0 },
    { x: 30, y: 30 },
    { x: -10, y: 30 },
  ];

  it("a road band restricts by perpendicular distance to the road line, past the edge ends", () => {
    const plot = plotOf(trap);
    const [f] = buildFrontages(plot, [{ edgeIndex: 0, widthM: 20 }]);
    const s = buildPlate(plot, { buffers: [], bands: [{ frontage: f, depth: 10 }] });
    // part of the trapezoid with y >= 10: widths 26.67 and 40 over 20 m
    expect(shapeArea(s)).toBeCloseTo(((20 + 20 * (10 / 30) + 40) / 2) * 20, 0);
  });

  it("height at the back corner is 2 x (perpendicular distance + W), not distance to the edge end", () => {
    const plot = plotOf(trap);
    const [f] = buildFrontages(plot, [{ edgeIndex: 0, widthM: 20 }]);
    const at = (h: number) => shapeArea(buildPlate(plot, { buffers: [], bands: [{ frontage: f, depth: h / 2 - 20 }] }));
    // 2 x (30 + 20) = 100 m. Distance to the edge end would allow 2 x (31.6 + 20) = 103 m.
    expect(at(99)).toBeGreaterThan(15);
    expect(at(100.5)).toBe(0);
  });

  it("merges consecutive near-collinear road edges into one frontage", () => {
    const kinked: Pt[] = [
      { x: 0, y: 0 },
      { x: 20, y: 0.5 },
      { x: 40, y: 0 },
      { x: 40, y: 40 },
      { x: 0, y: 40 },
    ];
    const plot = plotOf(kinked);
    const fs = buildFrontages(plot, [
      { edgeIndex: 0, widthM: 12 },
      { edgeIndex: 1, widthM: 12 },
    ]);
    expect(fs.length).toBe(1);
    expect(fs[0].edgeIndices).toEqual([0, 1]);
    expect(fs[0].lengthM).toBeCloseTo(40, 3);
  });

  it("keeps two roads at a corner as two frontages", () => {
    const plot = plotOf(sq40);
    const fs = buildFrontages(plot, [
      { edgeIndex: 0, widthM: 30 },
      { edgeIndex: 1, widthM: 4 },
    ]);
    expect(fs.length).toBe(2);
  });

  it("finds the inward side for clockwise input", () => {
    const cw = [...trap].reverse(); // edge 0 is now (-10,30) -> (30,30), the back edge
    const plot = plotOf(cw);
    const [f] = buildFrontages(plot, [{ edgeIndex: 0, widthM: 10 }]);
    expect(f.normal.y).toBeCloseTo(-1, 6);
    expect(f.depthM).toBeCloseTo(30, 6);
  });
});

describe("sliceAt", () => {
  it("gives the exact plate at any height and reuses plates with the same setbacks", async () => {
    const { createSlicer } = await import("@/lib/geometry/slicer");
    const plot = plotOf(sq40);
    const frontages = buildFrontages(plot, [{ edgeIndex: 0, widthM: 10 }]);
    // 2 m sides up to 9 m then 3 m; road band max(1 m, h/2 - 10)
    const slice = createSlicer(plot, frontages, (h) => ({
      edges: [0, 1, 2, 3].map((i) => (i === 0 ? 0 : h <= 9 ? 2 : 3)),
      frontages: [Math.max(1, h / 2 - 10)],
    }));
    expect(shapeArea(slice(5))).toBeCloseTo(36 * 37, 1);
    expect(shapeArea(slice(12))).toBeCloseTo(34 * 36, 1);
    // at 30 m the road band is 5 m deep: 34 x (40 - 3 - 5)
    expect(shapeArea(slice(30))).toBeCloseTo(34 * 32, 1);
    expect(slice(3)).toBe(slice(5));
  });
});
