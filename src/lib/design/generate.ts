/**
 * Concept massings that fit the envelope. Each design picks a regime and every floor is clipped
 * to that regime's plate at the floor's base and top. Floors stop at the floor area cap (FAR and
 * the MR33 size limit), at the regime's height limit, or when the plate is too small.
 * The footprint is held to what the open-space rules allow.
 * The tower is a compact block as tall as the plate allows; the slab is a long, lower bar.
 */
import {
  insetShape,
  intersectShapes,
  rectShape,
  shapeArea,
  shapeCentroid,
  shapePoints,
  unionShapes,
  type Pt,
  type Shape,
} from "../geometry/shape";
import type { Slicer } from "../geometry/slicer";
import {
  LOW_RISE_TOP_M,
  maxFootprintSqm,
  sizeCapSqm,
  zoneCapSqm,
  type Context,
  type FrontageStatus,
  type LocalEnvelope,
} from "../rules/evaluate";
import { Y8, clearSpaceM, sideSetbackM } from "../rules/y8";
import type { Design, DesignId, MultiPolygon, Regime } from "../types";
import { checkDesign, retailFloorIndexes } from "./checklist";

/** Floors smaller than this are not worth building. */
const MIN_FLOOR_SQM = 30;
/** A design stops when the envelope cuts a floor below this share of its planned plate. */
const MIN_PLAN_SHARE = 0.6;
const PODIUM_FLOORS = 3;
/** Smallest tower floor worth a lift core and stairs. */
const MIN_TOWER_SQM = 600;
/** A tower is at most this many times as tall as its floor plate is wide. */
const MAX_SLENDERNESS = 8;
/** Depth of a double-loaded slab block. */
const SLAB_DEPTH_M = 18;
/** Smallest slab footprint: a bar twice as long as it is deep. */
const MIN_SLAB_SQM = 2 * SLAB_DEPTH_M * SLAB_DEPTH_M;

export interface DesignInputs {
  plotAreaSqm: number;
  slicers: Record<Regime, Slicer>;
  envelopes: Record<Regime, LocalEnvelope>;
  status: FrontageStatus;
}

export interface LocalFloor {
  index: number;
  baseM: number;
  topM: number;
  shape: Shape;
  /** Whole square metres, as displayed. */
  areaSqm: number;
}

export interface LocalDesign {
  id: DesignId;
  name: string;
  regime: Regime;
  isReference: boolean;
  floors: LocalFloor[];
  heightM: number;
  totalFloorAreaSqm: number;
  footprintSqm: number;
}

const round2 = (x: number) => Math.round(x * 100) / 100;

/**
 * Shrinks a shape evenly until its area is at most maxSqm (within half a square metre).
 * Area falls smoothly with the inset, so false position (Illinois variant) needs only a few offsets.
 */
function fitArea(s: Shape, maxSqm: number): Shape {
  const a = shapeArea(s);
  if (a <= maxSqm) return s;
  if (maxSqm <= 0) return [];
  let lo = 0;
  let fLo = a - maxSqm; // > 0: still too big
  let hi = Math.sqrt(a) / 2;
  let hiShape = insetShape(s, hi);
  let fHi = shapeArea(hiShape) - maxSqm; // <= 0
  let side = 0;
  for (let i = 0; i < 30 && fHi < -0.5; i++) {
    const t = (lo * fHi - hi * fLo) / (fHi - fLo);
    const shape = insetShape(s, t);
    const ft = shapeArea(shape) - maxSqm;
    if (ft > 0) {
      lo = t;
      fLo = ft;
      if (side === -1) fHi /= 2;
      side = -1;
    } else {
      hi = t;
      hiShape = shape;
      fHi = ft;
      if (side === 1) fLo /= 2;
      side = 1;
    }
  }
  return hiShape;
}

function convexHull(pts: Pt[]): Pt[] {
  const p = [...pts].sort((a, b) => a.x - b.x || a.y - b.y);
  if (p.length < 3) return p;
  const cross = (o: Pt, a: Pt, b: Pt) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const lower: Pt[] = [];
  for (const q of p) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], q) <= 0) lower.pop();
    lower.push(q);
  }
  const upper: Pt[] = [];
  for (const q of [...p].reverse()) {
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], q) <= 0) upper.pop();
    upper.push(q);
  }
  return [...lower.slice(0, -1), ...upper.slice(0, -1)];
}

/** The smallest rectangle around the shape: direction of its long side and its short side. */
function minRect(s: Shape): { u: Pt; width: number } {
  const hull = convexHull(shapePoints(s));
  let best = { area: Infinity, u: { x: 1, y: 0 }, width: 0 };
  for (let i = 0; i < hull.length; i++) {
    const a = hull[i];
    const b = hull[(i + 1) % hull.length];
    const l = Math.hypot(b.x - a.x, b.y - a.y);
    if (l === 0) continue;
    const u = { x: (b.x - a.x) / l, y: (b.y - a.y) / l };
    let minU = Infinity, maxU = -Infinity, minN = Infinity, maxN = -Infinity;
    for (const p of hull) {
      const su = p.x * u.x + p.y * u.y;
      const sn = -p.x * u.y + p.y * u.x;
      minU = Math.min(minU, su); maxU = Math.max(maxU, su);
      minN = Math.min(minN, sn); maxN = Math.max(maxN, sn);
    }
    const area = (maxU - minU) * (maxN - minN);
    if (area < best.area) {
      best = { area, u: maxU - minU >= maxN - minN ? u : { x: -u.y, y: u.x }, width: Math.min(maxU - minU, maxN - minN) };
    }
  }
  return best;
}

/** Direction of the long side of the smallest rectangle around the shape. */
const longAxis = (s: Shape): Pt => minRect(s).u;

interface StackSpec {
  regime: Regime;
  /** Intended plate for floor i before the envelope clip, or null for the whole envelope. */
  plan: (i: number) => Shape | null;
  capSqm: number;
  topLimitM: number;
}

function stackFloors(ctx: Context, inp: DesignInputs, spec: StackSpec, buildingTopM: number, maxFloors: number): LocalFloor[] {
  const f = ctx.assumptions.floorToFloorM;
  const slice = inp.slicers[spec.regime];
  const floors: LocalFloor[] = [];
  let total = 0;
  for (let i = 0; i < maxFloors; i++) {
    const baseM = round2(i * f);
    const topM = round2((i + 1) * f);
    if (topM > spec.topLimitM + 1e-9) break;
    // Every setback depth grows with height, so the plate at the floor's top lies inside the
    // plate at its base: clipping to the top plate clips to both.
    const envelope = slice(topM, { buildingTopM });
    const plan = spec.plan(i);
    let shape = plan ? intersectShapes(plan, envelope) : envelope;
    let areaSqm = Math.round(shapeArea(shape));
    if (areaSqm < MIN_FLOOR_SQM) break;
    if (plan && areaSqm < MIN_PLAN_SHARE * shapeArea(plan)) break;
    if (total + areaSqm > spec.capSqm) {
      const room = spec.capSqm - total;
      if (room < MIN_FLOOR_SQM) break;
      shape = fitArea(shape, room - 0.5);
      areaSqm = Math.round(shapeArea(shape));
      if (areaSqm < MIN_FLOOR_SQM || total + areaSqm > spec.capSqm) break;
      floors.push({ index: i, baseM, topM, shape, areaSqm });
      break;
    }
    floors.push({ index: i, baseM, topM, shape, areaSqm });
    total += areaSqm;
  }
  return floors;
}

/**
 * Whole-building rules (side setback, clear space) depend on the final height, so stack once
 * assuming the tallest building the regime allows, then again with the height actually reached.
 * Plates only grow in the second pass, so it is never less safe.
 */
function stack(ctx: Context, inp: DesignInputs, spec: StackSpec): LocalFloor[] {
  const f = ctx.assumptions.floorToFloorM;
  const first = stackFloors(ctx, inp, spec, spec.topLimitM, Infinity);
  if (!first.length) return first;
  const reached = first.length * f;
  // Skip the second pass when the reached height gives the same whole-building setbacks.
  const same =
    clearSpaceM(reached) === clearSpaceM(spec.topLimitM) &&
    (spec.regime === "high-rise" || sideSetbackM(reached, f) === sideSetbackM(spec.topLimitM, f));
  if (same) return first;
  const second = stackFloors(ctx, inp, spec, reached, first.length);
  return second.length ? second : first;
}

function finish(id: DesignId, name: string, regime: Regime, floors: LocalFloor[], isReference = false): LocalDesign {
  return {
    id,
    name,
    regime,
    isReference,
    floors,
    heightM: floors.length ? floors[floors.length - 1].topM : 0,
    totalFloorAreaSqm: floors.reduce((s, fl) => s + fl.areaSqm, 0),
    footprintSqm: Math.round(shapeArea(unionShapes(floors.map((fl) => fl.shape)))),
  };
}

function regimeTop(inp: DesignInputs, regime: Regime): number {
  return regime === "low-rise" ? Math.min(LOW_RISE_TOP_M, inp.envelopes["low-rise"].maxHeightM) : inp.envelopes["high-rise"].maxHeightM;
}

function capFor(ctx: Context, inp: DesignInputs, regime: Regime): number {
  return Math.min(zoneCapSqm(ctx, inp.plotAreaSqm), sizeCapSqm(inp.status, regime));
}

/**
 * The part of the plate inside a square centred on c (turned to u), sized so the part is as
 * close to targetSqm as possible without going over. A larger target gives a square that
 * contains the smaller one, so a podium made this way holds the tower above it.
 */
function squareIn(plate: Shape, c: Pt, u: Pt, targetSqm: number): Shape {
  const cut = (side: number) => intersectShapes(plate, rectShape(c, u, side, side));
  let lo = 0;
  let hi = Math.sqrt(targetSqm);
  while (shapeArea(cut(hi)) < targetSqm && hi < 1e4) hi *= 1.5;
  let best: Shape = [];
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2;
    const s = cut(mid);
    if (shapeArea(s) <= targetSqm) {
      lo = mid;
      best = s;
    } else hi = mid;
  }
  return best;
}

function towerPodiumIn(ctx: Context, inp: DesignInputs, regime: Regime): LocalDesign {
  const f = ctx.assumptions.floorToFloorM;
  const capSqm = capFor(ctx, inp, regime);
  const topLimitM = regimeTop(inp, regime);
  const footprint = maxFootprintSqm(inp.plotAreaSqm, capSqm, ctx.buildingType);
  const slice = inp.slicers[regime];
  const plateAt = (h: number, topM: number) => slice(h, { buildingTopM: regime === "high-rise" ? Math.max(topM, Y8.highRiseM) : topM });
  const lowest = regime === "high-rise" ? Math.ceil(Y8.highRiseM / f - 1e-9) : 1;

  // The tallest tower whose top plate still holds an even share of the cap on every floor,
  // no taller than MAX_SLENDERNESS times its plate width.
  for (let n = Math.floor(topLimitM / f + 1e-9); n >= lowest; n--) {
    const topM = n * f;
    const plate = plateAt(topM, topM);
    const target = Math.min(footprint, Math.max(MIN_TOWER_SQM, capSqm / n));
    if (shapeArea(plate) < target) continue;
    const c = shapeCentroid(plate);
    const u = longAxis(plate);
    const tower = squareIn(plate, c, u, target);
    if (topM > MAX_SLENDERNESS * minRect(tower).width + 1e-6) continue;
    const t = shapeArea(tower);
    // A podium only where the tower alone falls short of the cap and a wider base adds area.
    let podiumFloors = 0;
    let podium = tower;
    if (n * t < capSqm - MIN_FLOOR_SQM) {
      const wide = squareIn(plateAt(PODIUM_FLOORS * f, topM), c, u, footprint);
      const p = shapeArea(wide);
      if (p > t + MIN_FLOOR_SQM) {
        podium = wide;
        podiumFloors = PODIUM_FLOORS;
        for (let k = 1; k < PODIUM_FLOORS; k++) {
          if (k * p + (n - k) * t >= capSqm) {
            podiumFloors = k;
            break;
          }
        }
      }
    }
    const floors = stack(ctx, inp, { regime, capSqm, topLimitM: topM, plan: (i) => (i < podiumFloors ? podium : tower) });
    const hasPodium = podiumFloors > 0 && floors.length > podiumFloors;
    return finish("tower-podium", hasPodium ? "Tower with podium" : "Tower", regime, floors);
  }

  // No plate holds a tower floor: build on the largest footprint the plate allows.
  const base = fitArea(plateAt(f, topLimitM), footprint);
  const floors = base.length ? stack(ctx, inp, { regime, capSqm, topLimitM, plan: () => base }) : [];
  return finish("tower-podium", "Tower", regime, floors);
}

/** Low-rise when that already reaches the floor area cap; otherwise high-rise if the frontage allows it. */
function towerPodium(ctx: Context, inp: DesignInputs): LocalDesign {
  const highOk = inp.envelopes["high-rise"].available && inp.envelopes["high-rise"].slices.length > 0;
  if (!highOk) return towerPodiumIn(ctx, inp, "low-rise");
  const zoneCap = zoneCapSqm(ctx, inp.plotAreaSqm);
  // Upper bound on low-rise floor area: the largest footprint on every floor under 23 m.
  const lowFloors = Math.floor(regimeTop(inp, "low-rise") / ctx.assumptions.floorToFloorM);
  const lowBound = maxFootprintSqm(inp.plotAreaSqm, zoneCap, ctx.buildingType) * lowFloors;
  if (lowBound < zoneCap - MIN_FLOOR_SQM) return towerPodiumIn(ctx, inp, "high-rise");
  const low = towerPodiumIn(ctx, inp, "low-rise");
  if (low.totalFloorAreaSqm >= zoneCap - MIN_FLOOR_SQM) return low;
  const high = towerPodiumIn(ctx, inp, "high-rise");
  return high.totalFloorAreaSqm > low.totalFloorAreaSqm ? high : low;
}

/**
 * A bar SLAB_DEPTH_M deep along the plate's long side. Its length gives one floor fewer than the
 * low-rise limit allows for the cap, so on a large plot it is a long, lower block, never a one-floor pancake.
 */
function slab(ctx: Context, inp: DesignInputs): LocalDesign {
  const regime: Regime = "low-rise";
  const f = ctx.assumptions.floorToFloorM;
  const capSqm = capFor(ctx, inp, regime);
  const topLimitM = regimeTop(inp, regime);
  const ground = inp.slicers[regime](f, { buildingTopM: topLimitM });
  const floorsWanted = Math.max(1, Math.floor(topLimitM / f + 1e-9) - 1);
  const target = Math.min(maxFootprintSqm(inp.plotAreaSqm, capSqm, ctx.buildingType), Math.max(MIN_SLAB_SQM, capSqm / floorsWanted));
  let base: Shape = [];
  if (ground.length) {
    const bar = rectShape(shapeCentroid(ground), longAxis(ground), Math.min(2 * ctx.plot.extentM, target / SLAB_DEPTH_M), SLAB_DEPTH_M);
    base = fitArea(intersectShapes(ground, bar), target);
  }
  const floors = base.length ? stack(ctx, inp, { regime, capSqm, topLimitM, plan: () => base }) : [];
  return finish("slab", "Mid-rise slab", regime, floors);
}

/** Each floor takes the full plate. Shown for comparison, never counted as a design. */
function reference(ctx: Context, inp: DesignInputs): LocalDesign {
  const regime: Regime = inp.envelopes["high-rise"].available && inp.envelopes["high-rise"].slices.length ? "high-rise" : "low-rise";
  const floors = stack(ctx, inp, { regime, capSqm: Infinity, topLimitM: regimeTop(inp, regime), plan: () => null });
  return finish("envelope-reference", "Envelope reference (ignores floor area limits)", regime, floors, true);
}

export function generateLocal(ctx: Context, inp: DesignInputs): { designs: LocalDesign[]; reference: LocalDesign } {
  return { designs: [towerPodium(ctx, inp), slab(ctx, inp)], reference: reference(ctx, inp) };
}

export function generateDesigns(
  ctx: Context,
  inp: DesignInputs,
  toLngLat: (s: Shape) => MultiPolygon,
): { designs: Design[]; reference: Design } {
  const out = generateLocal(ctx, inp);
  const convert = (d: LocalDesign): Design => {
    const shops = new Set(ctx.buildingType === "mixed-use" ? retailFloorIndexes(ctx, d.floors) : []);
    return {
      id: d.id,
      name: d.name,
      regime: d.regime,
      isReference: d.isReference,
      floors: d.floors.map((fl) => ({
        index: fl.index,
        baseM: fl.baseM,
        topM: fl.topM,
        polygons: toLngLat(fl.shape),
        areaSqm: fl.areaSqm,
        ...(shops.has(fl.index) ? { use: "retail" as const } : {}),
      })),
      totalFloorAreaSqm: d.totalFloorAreaSqm,
      heightM: d.heightM,
      footprintSqm: d.footprintSqm,
      ...checkDesign(ctx, inp, d),
    };
  };
  return { designs: out.designs.map(convert), reference: convert(out.reference) };
}
