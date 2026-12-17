import { makeFrame } from "@/lib/geometry/frame";
import type { LngLat, PlotInput, RoadEdge } from "@/lib/types";

const frame = makeFrame([[100.56, 13.73]]);

/** Turns a ring in metres (x east, y north) into lng/lat near Bangkok. */
export function lngLat(ring: [number, number][]): LngLat[] {
  return ring.map(([x, y]) => frame.toLngLat({ x, y }));
}

export const SQ40: [number, number][] = [
  [0, 0],
  [40, 0],
  [40, 40],
  [0, 40],
];

export const L_SHAPE: [number, number][] = [
  [0, 0],
  [40, 0],
  [40, 20],
  [20, 20],
  [20, 40],
  [0, 40],
];

export function road(edgeIndex: number, widthM: number): RoadEdge {
  return { edgeIndex, widthM, widthSource: "manual" };
}

export function input(ring: [number, number][], roads: RoadEdge[], extra: Partial<PlotInput> = {}): PlotInput {
  return { ring: lngLat(ring), roads, buildingType: "condo", disabledRules: [], ...extra };
}
