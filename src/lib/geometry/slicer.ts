/**
 * sliceAt(h): the exact floor plate allowed at height h, from per-edge setback depths.
 *
 * Side edges are segment buffers; road frontages are bands along the road line.
 * Plates are cached by their depth signature, so heights where no depth changes
 * (for example every floor below where the road height rule starts to bite) cost one lookup.
 */
import type { Frontage } from "./frontage";
import { buildPlate, roadBand, roadBandBeyond, subtractShapes, type EdgeBuffer, type PlotGeom, type Shape } from "./shape";

export interface Depths {
  /** One depth per drawn edge, in metres (0 for none). Road edges are usually 0 here. */
  edges: number[];
  /** One depth per frontage, in metres from the road line into the plot. */
  frontages: number[];
  /** Road bands that only count more than `beyondM` from another frontage's road line. */
  partial?: { frontage: number; depth: number; beyond: number; beyondM: number }[];
}

export interface SliceOptions {
  /** Height of the whole building's roof deck, for rules that depend on the building, not the level. */
  buildingTopM?: number;
}

export type DepthFn = (h: number, opts: SliceOptions) => Depths;
export type Slicer = (h: number, opts?: SliceOptions) => Shape;

const key = (xs: number[]) => xs.map((x) => (x > 0 ? Math.round(x * 1000) : 0)).join(",");

export function createSlicer(plot: PlotGeom, frontages: Frontage[], depthsAt: DepthFn): Slicer {
  const ring = plot.originalRing;
  const n = ring.length;
  const bases = new Map<string, Shape>();
  const plates = new Map<string, Shape>();

  const baseFor = (edges: number[]): Shape => {
    const k = key(edges);
    let base = bases.get(k);
    if (!base) {
      const buffers: EdgeBuffer[] = edges.map((depth, i) => ({ a: ring[i], b: ring[(i + 1) % n], depth }));
      base = buildPlate(plot, { buffers, bands: [] });
      bases.set(k, base);
    }
    return base;
  };

  return (h, opts = {}) => {
    const d = depthsAt(h, opts);
    const partial = d.partial ?? [];
    const k = `${key(d.edges)}|${key(d.frontages)}|${partial.map((p) => `${p.frontage}:${key([p.depth])}:${p.beyond}:${p.beyondM}`).join(",")}`;
    let plate = plates.get(k);
    if (!plate) {
      const cut = frontages.flatMap((f, i) => roadBand(f, d.frontages[i] ?? 0, plot.extentM));
      for (const p of partial) {
        cut.push(...roadBandBeyond(frontages[p.frontage], p.depth, frontages[p.beyond], p.beyondM, plot.extentM));
      }
      plate = subtractShapes(baseFor(d.edges), cut);
      plates.set(k, plate);
    }
    return plate;
  };
}
