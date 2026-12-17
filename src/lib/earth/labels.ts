/**
 * Label maths for the Photoreal 3D view: where road, station and design labels go, and
 * which of them fit on screen. Pure functions; the scene turns the results into DOM tags.
 * Plan points are metres east (x) and north (y) of the plot frame centre.
 */

export interface XY {
  x: number;
  y: number;
}

export interface RoadLine {
  name: string;
  points: XY[];
}

export interface RoadLabel {
  name: string;
  /** Middle of the road's longest stretch inside the radius. */
  at: XY;
  /** Unit direction of the road at that point, for turning the text along it. */
  dir: XY;
  lengthM: number;
}

export interface StationPoint {
  name: string;
  colour: string;
  at: XY;
}

export interface StationLabel {
  name: string;
  /** One colour per line serving the station. */
  colours: string[];
  at: XY;
  distanceM: number;
}

/** A label's box on screen, centred on its anchor, in CSS pixels. */
export interface ScreenBox {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  priority: number;
  /** Always shown while on screen: the design and plot tags. */
  pinned?: boolean;
}

/** Stretches shorter than this cannot carry a readable name. */
const MIN_ROAD_RUN_M = 30;
/** Labels this far away are drawn at full size; nearer ones stop growing at the top of the range. */
const SCALE_REF_M = 380;
const SCALE_MIN = 0.7;
const SCALE_MAX = 1.1;
/** Gap kept between two labels on screen. */
const LABEL_GAP_PX = 4;

const len = (a: XY, b: XY) => Math.hypot(b.x - a.x, b.y - a.y);

/** Parameter range [t0, t1] of segment a to b inside the circle of radius r at the origin, or null. */
function segmentInCircle(a: XY, b: XY, r: number): [number, number] | null {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const A = dx * dx + dy * dy;
  const B = 2 * (a.x * dx + a.y * dy);
  const C = a.x * a.x + a.y * a.y - r * r;
  if (A === 0) return C <= 0 ? [0, 1] : null;
  const disc = B * B - 4 * A * C;
  if (disc < 0) return null;
  const s = Math.sqrt(disc);
  const t0 = Math.max(0, (-B - s) / (2 * A));
  const t1 = Math.min(1, (-B + s) / (2 * A));
  return t0 < t1 ? [t0, t1] : null;
}

/** The parts of a polyline inside a circle of radius r around the origin, as separate runs. */
export function clipToCircle(points: XY[], r: number): XY[][] {
  const runs: XY[][] = [];
  let run: XY[] = [];
  const at = (a: XY, b: XY, t: number): XY => (t === 0 ? a : t === 1 ? b : { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
  for (let i = 0; i + 1 < points.length; i++) {
    const a = points[i];
    const b = points[i + 1];
    const span = segmentInCircle(a, b, r);
    if (!span) {
      if (run.length > 1) runs.push(run);
      run = [];
      continue;
    }
    const [t0, t1] = span;
    const p0 = at(a, b, t0);
    if (t0 > 0 || run.length === 0) {
      if (run.length > 1) runs.push(run);
      run = [p0];
    }
    run.push(at(a, b, t1));
    if (t1 < 1) {
      runs.push(run);
      run = [];
    }
  }
  if (run.length > 1) runs.push(run);
  return runs;
}

/** Point and direction halfway along a run, by length. */
function middleOf(run: XY[]): { at: XY; dir: XY; lengthM: number } {
  let total = 0;
  for (let i = 0; i + 1 < run.length; i++) total += len(run[i], run[i + 1]);
  let left = total / 2;
  for (let i = 0; i + 1 < run.length; i++) {
    const a = run[i];
    const b = run[i + 1];
    const l = len(a, b);
    if (l > 0 && (left <= l || i + 2 === run.length)) {
      const t = Math.min(1, left / l);
      return {
        at: { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t },
        dir: { x: (b.x - a.x) / l, y: (b.y - a.y) / l },
        lengthM: total,
      };
    }
    left -= l;
  }
  return { at: run[0], dir: { x: 1, y: 0 }, lengthM: total };
}

/**
 * One label per road name within the radius, at the middle of that road's longest stretch
 * inside it. Both carriageways of a road share a name, so they get one label. Longest first.
 */
export function roadLabels(lines: RoadLine[], radiusM: number): RoadLabel[] {
  const best = new Map<string, RoadLabel>();
  for (const line of lines) {
    const name = line.name.trim();
    if (!name) continue;
    for (const run of clipToCircle(line.points, radiusM)) {
      const mid = middleOf(run);
      if (mid.lengthM < MIN_ROAD_RUN_M) continue;
      const prev = best.get(name);
      if (!prev || mid.lengthM > prev.lengthM) best.set(name, { name, ...mid });
    }
  }
  return [...best.values()].sort((a, b) => b.lengthM - a.lengthM);
}

/** Stations within the radius, nearest first. An interchange listed once per line becomes one label with each line's colour. */
export function stationLabels(points: StationPoint[], radiusM: number): StationLabel[] {
  const byName = new Map<string, StationLabel>();
  for (const p of points) {
    const d = Math.hypot(p.at.x, p.at.y);
    if (d > radiusM) continue;
    const prev = byName.get(p.name);
    if (!prev) byName.set(p.name, { name: p.name, colours: [p.colour], at: p.at, distanceM: d });
    else {
      if (!prev.colours.includes(p.colour)) prev.colours.push(p.colour);
      if (d < prev.distanceM) Object.assign(prev, { at: p.at, distanceM: d });
    }
  }
  return [...byName.values()].sort((a, b) => a.distanceM - b.distanceM);
}

/** "Slab, 3 floors, 9.6 m". */
export function designTag(design: { name: string; floors: unknown[]; heightM: number }): string {
  const n = design.floors.length;
  const h = Math.round(design.heightM * 10) / 10;
  return `${design.name}, ${n} ${n === 1 ? "floor" : "floors"}, ${h} m`;
}

/** The "Your plot" tag sits at the middle of the road edge, or of edge 0 when there is no road. */
export function plotTagAnchor(ring: XY[], roadEdge?: number): XY {
  const i = roadEdge !== undefined && roadEdge >= 0 && roadEdge < ring.length ? roadEdge : 0;
  const a = ring[i];
  const b = ring[(i + 1) % ring.length];
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

/** Screen angle in degrees for text along a direction (dx, dy, y down), turned so it never reads upside down. */
export function uprightAngle(dx: number, dy: number): number {
  let deg = (Math.atan2(dy, dx) * 180) / Math.PI;
  if (deg > 90) deg -= 180;
  else if (deg <= -90) deg += 180;
  return deg;
}

/** Width and height of the upright box around a w x h label turned by deg. */
export function rotatedBounds(w: number, h: number, deg: number): { w: number; h: number } {
  const r = (deg * Math.PI) / 180;
  const c = Math.abs(Math.cos(r));
  const s = Math.abs(Math.sin(r));
  return { w: w * c + h * s, h: w * s + h * c };
}

/** Label size for a camera distance in metres: smaller far away, capped close up. */
export function labelScale(distanceM: number): number {
  return Math.min(SCALE_MAX, Math.max(SCALE_MIN, SCALE_REF_M / Math.max(distanceM, 1)));
}

/** Compass heading in degrees clockwise from north, from the camera's forward vector in the scene frame (+Z north, -X east). */
export function headingDeg(fx: number, fz: number): number {
  const deg = (Math.atan2(-fx, fz) * 180) / Math.PI;
  return (deg + 360) % 360;
}

/**
 * Which labels to show: pinned tags first, then by priority, each kept only if its anchor is on
 * screen and its box does not overlap one already kept.
 */
export function declutter(boxes: ScreenBox[], viewW: number, viewH: number): Set<string> {
  const order = [...boxes].sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned) || b.priority - a.priority);
  const kept: ScreenBox[] = [];
  const shown = new Set<string>();
  for (const b of order) {
    if (b.x < 0 || b.y < 0 || b.x > viewW || b.y > viewH) continue;
    const hit = kept.some(
      (k) =>
        Math.abs(k.x - b.x) * 2 < k.w + b.w + LABEL_GAP_PX * 2 && Math.abs(k.y - b.y) * 2 < k.h + b.h + LABEL_GAP_PX * 2,
    );
    if (hit && !b.pinned) continue;
    kept.push(b);
    shown.add(b.id);
  }
  return shown;
}

/** A label for the scene to draw: what it says, where it stands and how much it matters. */
export interface SceneLabel {
  id: string;
  kind: "road" | "station" | "design" | "plot";
  text: string;
  /** Plan position, metres east and north of the plot frame centre. */
  at: XY;
  /** Metres above the ground found under the plot. */
  heightM: number;
  /** Road direction, so the name runs along the road. */
  dir?: XY;
  /** Line colours for a station. */
  colours?: string[];
  /** Small second line of text, like a station's distance. */
  sub?: string;
  priority: number;
  pinned?: boolean;
}

/** Roads are named within this distance of the plot, stations within the next. */
export const ROAD_LABEL_RADIUS_M = 400;
export const STATION_LABEL_RADIUS_M = 1000;
/** Road names float just above the street; station tags sit at about platform height. */
const ROAD_LABEL_HEIGHT_M = 1.5;
const STATION_LABEL_HEIGHT_M = 12;
const TAG_GAP_M = 3;

/** Road and station labels around the plot. Stations outrank roads; longer roads outrank shorter ones. */
export function contextLabels(roads: RoadLine[], stations: StationPoint[]): SceneLabel[] {
  const out: SceneLabel[] = [];
  for (const s of stationLabels(stations, STATION_LABEL_RADIUS_M)) {
    out.push({
      id: `station:${s.name}`,
      kind: "station",
      text: s.name,
      sub: `${Math.round(s.distanceM / 10) * 10} m`,
      colours: s.colours,
      at: s.at,
      heightM: STATION_LABEL_HEIGHT_M,
      priority: 2000 - s.distanceM,
    });
  }
  for (const r of roadLabels(roads, ROAD_LABEL_RADIUS_M)) {
    out.push({ id: `road:${r.name}`, kind: "road", text: r.name, at: r.at, dir: r.dir, heightM: ROAD_LABEL_HEIGHT_M, priority: r.lengthM });
  }
  return out;
}

/** The "Your plot" tag and, with a design, its name tag above the roof. Both are always shown. */
export function tagLabels(
  ring: XY[],
  design: { name: string; floors: unknown[]; heightM: number } | null,
  roadEdge?: number,
): SceneLabel[] {
  if (ring.length < 3) return [];
  const out: SceneLabel[] = [
    { id: "plot", kind: "plot", text: "Your plot", at: plotTagAnchor(ring, roadEdge), heightM: 1, priority: 0, pinned: true },
  ];
  if (design) {
    const c = ring.reduce((a, p) => ({ x: a.x + p.x / ring.length, y: a.y + p.y / ring.length }), { x: 0, y: 0 });
    out.push({ id: "design", kind: "design", text: designTag(design), at: c, heightM: design.heightM + TAG_GAP_M, priority: 1, pinned: true });
  }
  return out;
}

/** Arrow key steps for a plot corner, in metres; Shift takes the bigger one. */
const KEY_STEP_M = 0.5;
const KEY_STEP_SHIFT_M = 2;

/**
 * Scene move (x, z) for an arrow key, relative to where the camera looks: up moves the corner away
 * from the viewer, right moves it to their right. Null for any other key.
 */
export function keyStep(key: string, headingDegrees: number, shift: boolean): { x: number; z: number } | null {
  const turns: Record<string, number> = { ArrowUp: 0, ArrowRight: 90, ArrowDown: 180, ArrowLeft: 270 };
  if (!(key in turns)) return null;
  const bearing = ((headingDegrees + turns[key]) * Math.PI) / 180;
  const m = shift ? KEY_STEP_SHIFT_M : KEY_STEP_M;
  // Compass bearing to the scene frame: north is +Z, east is -X.
  return { x: -Math.sin(bearing) * m, z: Math.cos(bearing) * m };
}
