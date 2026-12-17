import { describe, expect, it } from "vitest";
import { computeFeasibility } from "@/lib/engine";
import { makeFrame } from "@/lib/geometry/frame";
import { RAI_SQM, plotAt } from "@/lib/geometry/plotAt";
import type { LngLat } from "@/lib/types";

const CENTER: LngLat = [100.5498, 13.7937];
const frame = makeFrame([CENTER]);
const ll = (x: number, y: number) => frame.toLngLat({ x, y });
const local = (ring: LngLat[]) => ring.map((p) => frame.toLocal(p));

function area(ring: LngLat[]): number {
  const p = local(ring);
  let a = 0;
  for (let i = 0; i < p.length; i++) {
    const q = p[(i + 1) % p.length];
    a += p[i].x * q.y - q.x * p[i].y;
  }
  return Math.abs(a) / 2;
}
const len = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(b.x - a.x, b.y - a.y);
const angleDeg = (a: { x: number; y: number }, b: { x: number; y: number }) => (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
/** Angle between two undirected lines, 0..90 degrees. */
function lineAngleDiff(a1: number, a2: number): number {
  const d = Math.abs((((a1 - a2) % 180) + 180) % 180);
  return Math.min(d, 180 - d);
}
/** Signed distance of p from the line through a and b (positive on the left). */
function side(p: { x: number; y: number }, a: { x: number; y: number }, b: { x: number; y: number }): number {
  return ((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x)) / len(a, b);
}

describe("plotAt", () => {
  it("1 rai with no road: a 1.4 : 1 rectangle of 1,600 sqm centred on the point, no road edge", () => {
    expect(RAI_SQM).toBe(1600);
    const r = plotAt({ center: CENTER, areaSqm: RAI_SQM });
    expect(r.ring).toHaveLength(4);
    expect(Math.abs(area(r.ring) - 1600)).toBeLessThan(16);
    const p = local(r.ring);
    expect(len(p[0], p[1]) / len(p[1], p[2])).toBeCloseTo(1.4, 2);
    const cx = p.reduce((s, q) => s + q.x, 0) / 4;
    const cy = p.reduce((s, q) => s + q.y, 0) / 4;
    expect(Math.hypot(cx, cy)).toBeLessThan(0.5);
    expect(r.roads).toEqual([]);
  });

  it("40 x 30 m facing an east-west road: edge 0 is the 40 m front, parallel to the road, just off the road's edge", () => {
    const road = { line: [ll(-100, -30), ll(100, -30)], widthM: 12, roadName: "Samsen Road", widthSource: "manual" as const };
    const r = plotAt({ center: CENTER, widthM: 40, depthM: 30, road });
    const p = local(r.ring);
    expect(Math.abs(area(r.ring) - 1200)).toBeLessThan(12);
    expect(len(p[0], p[1])).toBeCloseTo(40, 1);
    expect(lineAngleDiff(angleDeg(p[0], p[1]), 0)).toBeLessThan(1);
    // the front edge sits half the road width plus 0.5 m from the road's centre line, on the point's side
    const a = frame.toLocal(road.line[0]);
    const b = frame.toLocal(road.line[1]);
    for (const q of [p[0], p[1]]) expect(side(q, a, b)).toBeCloseTo(6.5, 1);
    for (const q of [p[2], p[3]]) expect(side(q, a, b)).toBeCloseTo(36.5, 1);
    // centred along the road on the point
    expect((p[0].x + p[1].x) / 2).toBeCloseTo(0, 1);
    expect(r.roads).toEqual([{ edgeIndex: 0, widthM: 12, roadName: "Samsen Road", widthSource: "manual" }]);
  });

  it("follows the nearest segment of a bent road, at any angle, on the point's side", () => {
    // a road that runs east, then turns north-east at 30 degrees; the point is nearest the second segment
    const c30 = Math.cos(Math.PI / 6);
    const s30 = Math.sin(Math.PI / 6);
    const line = [ll(-300, 0), ll(-100, 0), ll(-100 + 400 * c30, 400 * s30)];
    const r = plotAt({ center: CENTER, areaSqm: 2 * RAI_SQM, road: { line, widthM: 8, widthSource: "osm-width" } });
    const p = local(r.ring);
    expect(Math.abs(area(r.ring) - 3200)).toBeLessThan(32);
    expect(lineAngleDiff(angleDeg(p[0], p[1]), 30)).toBeLessThan(1);
    const a = frame.toLocal(line[1]);
    const b = frame.toLocal(line[2]);
    const centreSide = Math.sign(side({ x: 0, y: 0 }, a, b));
    for (const q of p) expect(Math.sign(side(q, a, b))).toBe(centreSide);
    expect(Math.abs(side(p[0], a, b))).toBeCloseTo(4.5, 1);
    // width along the road is the long side
    expect(len(p[0], p[1]) / len(p[1], p[2])).toBeCloseTo(1.4, 2);
    expect(r.roads[0]).toMatchObject({ edgeIndex: 0, widthM: 8 });
  });

  it("width with an area gives the depth; one side alone gives a square", () => {
    const a = local(plotAt({ center: CENTER, widthM: 50, areaSqm: 2000 }).ring);
    expect(len(a[0], a[1])).toBeCloseTo(50, 1);
    expect(len(a[1], a[2])).toBeCloseTo(40, 1);
    const b = local(plotAt({ center: CENTER, depthM: 30 }).ring);
    expect(len(b[0], b[1])).toBeCloseTo(30, 1);
    expect(len(b[1], b[2])).toBeCloseTo(30, 1);
  });

  it("rejects sizes outside 100 to 100,000 sqm and bad numbers", () => {
    expect(() => plotAt({ center: CENTER, areaSqm: 50 })).toThrow(/100 and 100,000 sqm/);
    expect(() => plotAt({ center: CENTER, areaSqm: 200_000 })).toThrow(/100 and 100,000 sqm/);
    expect(() => plotAt({ center: CENTER, widthM: 400, depthM: 400 })).toThrow(/100 and 100,000 sqm/);
    expect(() => plotAt({ center: CENTER, widthM: -5, depthM: 30 })).toThrow(/size/);
    expect(() => plotAt({ center: CENTER })).toThrow(/size/);
    expect(() => plotAt({ center: [Number.NaN, 13.7], areaSqm: 1600 })).toThrow(/location/);
  });

  it("the result runs through the engine with the road on edge 0", () => {
    const road = { line: [ll(-100, -30), ll(100, -30)], widthM: 12, widthSource: "manual" as const };
    const r = plotAt({ center: CENTER, areaSqm: RAI_SQM, road });
    const res = computeFeasibility({ ...r, buildingType: "condo", disabledRules: [] });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(Math.abs(res.metrics.plotAreaSqm - 1600)).toBeLessThan(16);
    expect(res.metrics.regimeAvailable["high-rise"]).toBe(true);
  });
});
