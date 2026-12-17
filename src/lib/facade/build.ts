/**
 * One shared 3D building for every view (map, 3D city, AR), styled by building type.
 *
 * Local metres: x east, y up, z south, origin at the plot frame origin (makeFrame of the plot ring).
 * Every floor keeps its exact footprint. Each face is a strip between the floor's outer line and
 * a recessed glass line (a mitred inward offset), and all bands, piers, balconies and mullions sit
 * inside that strip, so the outline never grows.
 */
import * as THREE from "three";
import { makeFrame, type Frame } from "../geometry/frame";
import type { BuildingTypeId, Design, Floor, LngLat } from "../types";
import { styleFor, type FaceStyle, type MaterialKey, type TypeStyle } from "./styles";
import { facadeTexture, TEXTURE_BAY, type TextureRole } from "./textures";

export interface DesignObjectOptions {
  /** "high" models the facade in geometry; "low" paints windows on plain walls, for phones. */
  lod?: "high" | "low";
  /** Any CSS colour; walls and slabs lean toward it. */
  tint?: string;
  /** Night look: lit windows, darker walls. */
  dark?: boolean;
  /** The plot edge on the road, so the lobby entrance and its canopy face it. Defaults to the longest lobby face. */
  roadEdge?: [LngLat, LngLat];
}

type LowKey = "low-typical" | "low-lobby" | "low-retail";
export type PartKey = MaterialKey | LowKey;

interface Pt {
  x: number;
  y: number;
}
type V3 = [number, number, number];

class Bucket {
  pos: number[] = [];
  nor: number[] = [];
  uv: number[] = [];
}

/** Geometry for one floor (or the roof), before merging: triangles per material and mullion placements. */
export interface FloorParts {
  tris: Partial<Record<PartKey, Bucket>>;
  mullions: THREE.Matrix4[];
}

const MULLION_WIDTH = 0.08;
const MULLION_DEPTH = 0.12;
/** Balconies only on floors at least this big, on faces at least this long. */
const BALCONY_MIN_AREA = 150;
const BALCONY_MIN_FACE = 6;
/** Hotels get a roof pool when the roof is bigger than this. */
const POOL_MIN_ROOF_SQM = 400;
const PARAPET_DEPTH = 0.3;

// Plan (x east, y north) to scene (x east, y up, z south).
const v3 = (p: Pt, h: number): V3 => [p.x, h, -p.y];
const lerp = (a: Pt, b: Pt, t: number): Pt => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
const sub = (a: Pt, b: Pt): Pt => ({ x: a.x - b.x, y: a.y - b.y });
const len = (a: Pt) => Math.hypot(a.x, a.y);
const unit = (a: Pt): Pt => {
  const l = len(a) || 1;
  return { x: a.x / l, y: a.y / l };
};
const left = (e: Pt): Pt => ({ x: -e.y, y: e.x });
const cross = (a: Pt, b: Pt) => a.x * b.y - a.y * b.x;

function bucket(parts: FloorParts, key: PartKey): Bucket {
  return (parts.tris[key] ??= new Bucket());
}

/** Two triangles a-b-c, a-c-d with a flat normal from the winding. */
function quad(b: Bucket, a: V3, bb: V3, c: V3, d: V3, uv?: [number, number, number, number]) {
  const ux = bb[0] - a[0], uy = bb[1] - a[1], uz = bb[2] - a[2];
  const wx = c[0] - a[0], wy = c[1] - a[1], wz = c[2] - a[2];
  let nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
  const nl = Math.hypot(nx, ny, nz) || 1;
  nx /= nl;
  ny /= nl;
  nz /= nl;
  for (const v of [a, bb, c, a, c, d]) {
    b.pos.push(v[0], v[1], v[2]);
    b.nor.push(nx, ny, nz);
  }
  if (uv) {
    const [u0, v0, u1, v1] = uv;
    b.uv.push(u0, v0, u1, v0, u1, v1, u0, v0, u1, v1, u0, v1);
  }
}

/** A vertical face from plan a to b; the outside is on the right of a to b. */
function wall(b: Bucket, a: Pt, bb: Pt, y0: number, y1: number, uv?: [number, number, number, number]) {
  if (y1 - y0 <= 1e-4) return;
  quad(b, v3(a, y0), v3(bb, y0), v3(bb, y1), v3(a, y1), uv);
}

/** A flat four-point face; `up` when the points run anticlockwise in plan. */
function flat(b: Bucket, p: [Pt, Pt, Pt, Pt], h: number, up: boolean) {
  const [a, bb, c, d] = up ? p : [p[3], p[2], p[1], p[0]];
  quad(b, v3(a, h), v3(bb, h), v3(c, h), v3(d, h));
}

/** A closed box over a plan quad (anticlockwise). */
function block(b: Bucket, p: [Pt, Pt, Pt, Pt], y0: number, y1: number) {
  for (let i = 0; i < 4; i++) wall(b, p[i], p[(i + 1) % 4], y0, y1);
  flat(b, p, y1, true);
  flat(b, p, y0, false);
}

function appendGeometry(b: Bucket, geo: THREE.BufferGeometry, withUv: boolean) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  b.pos.push(...(g.getAttribute("position").array as Float32Array));
  b.nor.push(...(g.getAttribute("normal").array as Float32Array));
  if (withUv) b.uv.push(...(g.getAttribute("uv").array as Float32Array));
  if (g !== geo) g.dispose();
  geo.dispose();
}

function signedArea(r: Pt[]): number {
  let a = 0;
  for (let i = 0; i < r.length; i++) {
    const p = r[i];
    const q = r[(i + 1) % r.length];
    a += p.x * q.y - q.x * p.y;
  }
  return a / 2;
}

/** Drops repeated points and the closing point; outer rings run anticlockwise, holes clockwise. */
function cleanRing(ring: Pt[], anticlockwise: boolean): Pt[] {
  const out: Pt[] = [];
  for (const p of ring) if (!out.length || len(sub(p, out[out.length - 1])) > 0.01) out.push(p);
  while (out.length > 2 && len(sub(out[0], out[out.length - 1])) < 0.01) out.pop();
  if (signedArea(out) > 0 !== anticlockwise) out.reverse();
  return out;
}

/** Each edge moved inward by its own distance; corners where neighbouring moved edges meet. */
function miter(ring: Pt[], d: number[]): Pt[] {
  const n = ring.length;
  return ring.map((b, i) => {
    const prev = (i - 1 + n) % n;
    const e1 = unit(sub(b, ring[prev]));
    const e2 = unit(sub(ring[(i + 1) % n], b));
    const n1 = left(e1);
    const n2 = left(e2);
    const p1 = { x: b.x + n1.x * d[prev], y: b.y + n1.y * d[prev] };
    const p2 = { x: b.x + n2.x * d[i], y: b.y + n2.y * d[i] };
    const den = cross(e1, e2);
    if (Math.abs(den) < 1e-6) return p2;
    const t = cross(sub(p2, p1), e2) / den;
    const q = { x: p1.x + e1.x * t, y: p1.y + e1.y * t };
    const far = 3 * Math.max(d[prev], d[i], 0.01);
    if (len(sub(q, b)) <= far) return q;
    // Very sharp corner: step in along the bisector instead of shooting far out.
    const bis = unit({ x: n1.x + n2.x, y: n1.y + n2.y });
    return { x: b.x + bis.x * Math.max(d[prev], d[i]), y: b.y + bis.y * Math.max(d[prev], d[i]) };
  });
}

/** The recessed glass line. Recesses shrink when the floor is too small for them. */
function insetRing(ring: Pt[], d: number[]): { inner: Pt[]; d: number[] } {
  const area = signedArea(ring);
  for (const k of [1, 0.5, 0.25]) {
    const dk = d.map((x) => x * k);
    const inner = miter(ring, dk);
    const a = signedArea(inner);
    const sameWay = ring.every((p, i) => {
      const j = (i + 1) % ring.length;
      const eo = sub(ring[j], p);
      const ei = sub(inner[j], inner[i]);
      return eo.x * ei.x + eo.y * ei.y > 0;
    });
    if (Math.sign(a) === Math.sign(area) && Math.abs(a) < Math.abs(area) && sameWay) return { inner, d: dk };
  }
  return { inner: ring.map((p) => ({ ...p })), d: d.map(() => 0) };
}

function pointInRing(p: Pt, ring: Pt[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i];
    const b = ring[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

const UP = new THREE.Vector3(0, 1, 0);

/** One face of one floor: bands, glass, piers, mullions and balcony rail. */
function face(
  parts: FloorParts,
  o0: Pt,
  o1: Pt,
  q0: Pt,
  q1: Pt,
  style: FaceStyle,
  base: number,
  top: number,
) {
  const length = len(sub(o1, o0));
  if (length < 0.05) return;
  const at = (s: number, w: number) => lerp(lerp(o0, o1, s), lerp(q0, q1, s), w);
  const h = top - base;
  const sillTop = base + Math.min(style.sill, h * 0.6);
  const headBot = Math.max(sillTop, top - Math.min(style.head, h * 0.4));

  const band = (key: MaterialKey, y0: number, y1: number) => {
    if (y1 - y0 <= 1e-4) return;
    const b = bucket(parts, key);
    wall(b, o0, o1, y0, y1);
    flat(b, [o0, o1, q1, q0], y1, true);
    flat(b, [o0, o1, q1, q0], y0, false);
  };
  band(style.sillMat, base, sillTop);
  band(style.headMat, headBot, top);
  wall(bucket(parts, style.glassMat), q0, q1, sillTop, headBot);

  const bays = Math.max(1, Math.round(length / style.bay));
  const bayLen = length / bays;
  const k = bayLen / style.bay;
  for (let i = 0; i < bays; i++) {
    for (const p of style.piers) {
      if (p.front >= 1) continue;
      const s0 = Math.max(0, (i * bayLen + p.at * k) / length);
      const s1 = Math.min(1, (i * bayLen + (p.at + p.width) * k) / length);
      if (s1 - s0 <= 1e-4) continue;
      const f0 = at(s0, p.front);
      const f1 = at(s1, p.front);
      const g0 = at(s0, 1);
      const g1 = at(s1, 1);
      const b = bucket(parts, p.mat);
      wall(b, f0, f1, sillTop, headBot);
      wall(b, g0, f0, sillTop, headBot);
      wall(b, f1, g1, sillTop, headBot);
    }
    for (const m of style.mullions) {
      const s = (i * bayLen + m * k) / length;
      if (s < 0 || s > 1 || headBot - sillTop < 0.1) continue;
      const e = unit(sub(q1, q0));
      const c = at(s, 1);
      const out = { x: e.y, y: -e.x };
      const centre = { x: c.x + (out.x * MULLION_DEPTH) / 2, y: c.y + (out.y * MULLION_DEPTH) / 2 };
      parts.mullions.push(
        new THREE.Matrix4().compose(
          new THREE.Vector3(...v3(centre, (sillTop + headBot) / 2)),
          new THREE.Quaternion().setFromAxisAngle(UP, Math.atan2(e.y, e.x)),
          new THREE.Vector3(MULLION_WIDTH, headBot - sillTop, MULLION_DEPTH),
        ),
      );
    }
  }
  if (style.balustrade) wall(bucket(parts, "balustrade"), o0, o1, sillTop, Math.min(headBot, sillTop + style.balustrade));
}

type Role = "lobby" | "retail" | "typical";

function faceStyles(ring: Pt[], role: Role, style: TypeStyle, area: number, entrance: number): FaceStyle[] {
  if (role === "retail") return ring.map(() => style.retail);
  if (role === "lobby") return ring.map((_, i) => (i === entrance ? style.entrance : style.lobby));
  const styles = ring.map(() => style.typical);
  if (style.long && area >= BALCONY_MIN_AREA) {
    const lengths = ring.map((p, i) => len(sub(ring[(i + 1) % ring.length], p)));
    const order = lengths.map((l, i) => [l, i]).sort((a, b) => b[0] - a[0]);
    for (const [l, i] of order.slice(0, 2)) if (l >= BALCONY_MIN_FACE) styles[i] = style.long;
  }
  return styles;
}

function distToSegment(p: Pt, a: Pt, b: Pt): number {
  const ab = sub(b, a);
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * ab.x + (p.y - a.y) * ab.y) / (ab.x ** 2 + ab.y ** 2 || 1)));
  return len(sub(p, lerp(a, b, t)));
}

function entranceEdge(ring: Pt[], road: [Pt, Pt] | null): number {
  let best = 0;
  let bestScore = Infinity;
  ring.forEach((p, i) => {
    const q = ring[(i + 1) % ring.length];
    const score = road ? distToSegment(lerp(p, q, 0.5), road[0], road[1]) : -len(sub(q, p));
    if (score < bestScore) {
      bestScore = score;
      best = i;
    }
  });
  return best;
}

function roleOf(floor: Floor): Role {
  if (floor.use === "retail") return "retail";
  return floor.index === 0 ? "lobby" : "typical";
}

function planRings(frame: Frame, floor: Floor): { outer: Pt[]; holes: Pt[][] }[] {
  const toPt = (p: LngLat): Pt => frame.toLocal(p);
  return floor.polygons
    .filter((poly) => poly[0]?.length >= 3)
    .map(([outer, ...holes]) => ({
      outer: cleanRing(outer.map(toPt), true),
      holes: holes.filter((h) => h.length >= 3).map((h) => cleanRing(h.map(toPt), false)),
    }))
    .filter((p) => p.outer.length >= 3);
}

function cap(parts: FloorParts, key: PartKey, outer: Pt[], holes: Pt[][], h: number, withUv: boolean) {
  const shape = new THREE.Shape(outer.map((p) => new THREE.Vector2(p.x, p.y)));
  for (const hole of holes) shape.holes.push(new THREE.Path(hole.map((p) => new THREE.Vector2(p.x, p.y))));
  const geo = new THREE.ShapeGeometry(shape);
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, h, 0);
  appendGeometry(bucket(parts, key), geo, withUv);
}

function highFloor(parts: FloorParts, frame: Frame, floor: Floor, style: TypeStyle, road: [Pt, Pt] | null) {
  const role = roleOf(floor);
  for (const { outer, holes } of planRings(frame, floor)) {
    const area = Math.abs(signedArea(outer));
    for (const [ring, isOuter] of [[outer, true], ...holes.map((h) => [h, false] as const)] as [Pt[], boolean][]) {
      const styles = isOuter
        ? faceStyles(ring, role, style, area, role === "lobby" ? entranceEdge(ring, road) : -1)
        : faceStyles(ring, role, { ...style, long: undefined }, 0, -1);
      const { inner } = insetRing(
        ring,
        styles.map((s) => s.recess),
      );
      ring.forEach((p, i) => {
        const j = (i + 1) % ring.length;
        face(parts, p, ring[j], inner[i], inner[j], styles[i], floor.baseM, floor.topM);
      });
    }
    cap(parts, "roof", outer, holes, floor.topM, false);
  }
}

function lowFloor(parts: FloorParts, frame: Frame, floor: Floor, type: BuildingTypeId) {
  const role = roleOf(floor);
  const key: LowKey = `low-${role}`;
  const bay = TEXTURE_BAY[role === "typical" ? type : role];
  for (const { outer, holes } of planRings(frame, floor)) {
    for (const ring of [outer, ...holes]) {
      ring.forEach((p, i) => {
        const q = ring[(i + 1) % ring.length];
        const n = Math.max(1, Math.round(len(sub(q, p)) / bay));
        wall(bucket(parts, key), p, q, floor.baseM, floor.topM, [0, 0, n, 1]);
      });
    }
    cap(parts, "roof", outer, holes, floor.topM, true);
  }
}

/** A rectangle along `u`, centred at `c`, shrunk until it sits inside `ring`. Null if it never fits. */
function fitRect(ring: Pt[], c: Pt, u: Pt, w: number, d: number): [Pt, Pt, Pt, Pt] | null {
  const v = left(u);
  for (let s = 1; s > 0.2; s *= 0.8) {
    const hw = (w * s) / 2;
    const hd = (d * s) / 2;
    const corner = (a: number, b: number) => ({ x: c.x + u.x * a + v.x * b, y: c.y + u.y * a + v.y * b });
    const rect: [Pt, Pt, Pt, Pt] = [corner(-hw, -hd), corner(hw, -hd), corner(hw, hd), corner(-hw, hd)];
    if (rect.every((p) => pointInRing(p, ring))) return rect;
  }
  return null;
}

function roof(parts: FloorParts, frame: Frame, floor: Floor, style: TypeStyle) {
  const rings = planRings(frame, floor);
  if (!rings.length) return;
  const top = floor.topM;
  // Parapet (or office crown) round every outer ring.
  for (const { outer } of rings) {
    const { inner } = insetRing(
      outer,
      outer.map(() => PARAPET_DEPTH),
    );
    const key: MaterialKey = style.roof === "crown" ? "frame" : "slab";
    const b = bucket(parts, key);
    outer.forEach((p, i) => {
      const j = (i + 1) % outer.length;
      wall(b, p, outer[j], top, top + style.parapet);
      wall(b, inner[j], inner[i], top, top + style.parapet);
      flat(b, [p, outer[j], inner[j], inner[i]], top + style.parapet, true);
    });
  }

  // Roof equipment on the biggest part, lined up with its longest edge, kept inside the parapet.
  const main = rings.reduce((a, b) => (Math.abs(signedArea(b.outer)) > Math.abs(signedArea(a.outer)) ? b : a)).outer;
  const area = Math.abs(signedArea(main));
  const clear = insetRing(
    main,
    main.map(() => PARAPET_DEPTH + 0.6),
  ).inner;
  let longest = 0;
  main.forEach((p, i) => {
    if (len(sub(main[(i + 1) % main.length], p)) > len(sub(main[(longest + 1) % main.length], main[longest]))) longest = i;
  });
  const u = unit(sub(main[(longest + 1) % main.length], main[longest]));
  const v = left(u);
  const c = main.reduce((s, p) => ({ x: s.x + p.x / main.length, y: s.y + p.y / main.length }), { x: 0, y: 0 });
  const span = (axis: Pt) => {
    const t = main.map((p) => (p.x - c.x) * axis.x + (p.y - c.y) * axis.y);
    return Math.max(...t) - Math.min(...t);
  };
  const su = span(u);
  const sv = span(v);
  const along = (a: number, b = 0): Pt => ({ x: c.x + u.x * a + v.x * b, y: c.y + u.y * a + v.y * b });

  const plantBoxes = (offset: number) => {
    for (const side of [-1, 1]) {
      const r = fitRect(clear, along(offset, side * Math.min(2.2, sv * 0.18)), u, Math.min(4, su * 0.25), Math.min(2.6, sv * 0.2));
      if (r) block(bucket(parts, "plant"), r, top, top + 2.2);
    }
  };

  if (style.roof === "pool" && area > POOL_MIN_ROOF_SQM) {
    const deck = fitRect(clear, c, u, su * 0.75, sv * 0.6);
    if (deck) {
      block(bucket(parts, "deck"), deck, top, top + 0.15);
      const pool = fitRect(clear, along(su * 0.08), u, su * 0.45, sv * 0.3);
      if (pool) block(bucket(parts, "pool"), pool, top + 0.15, top + 0.3);
    }
    return;
  }
  if (style.roof === "tank") {
    const r = Math.min(1.5, Math.min(su, sv) * 0.12);
    const spot = fitRect(clear, along(su * 0.22), u, r * 2.4, r * 2.4);
    if (spot) {
      const centre = lerp(spot[0], spot[2], 0.5);
      block(bucket(parts, "slab"), spot, top, top + 0.4);
      const tank = new THREE.CylinderGeometry(r, r, r * 1.8, 16);
      tank.translate(centre.x, top + 0.4 + r * 0.9, -centre.y);
      appendGeometry(bucket(parts, "tank"), tank, false);
    }
    plantBoxes(-su * 0.18);
    return;
  }
  plantBoxes(0);
}

/** The building split per floor, before merging. Exposed for tests and for callers that need per-floor parts. */
export function facadeParts(
  design: Design,
  type: BuildingTypeId,
  plotRing: LngLat[],
  opts: DesignObjectOptions = {},
): { floors: FloorParts[]; roof: FloorParts } {
  const frame = makeFrame(plotRing);
  const style = styleFor(type);
  const road = opts.roadEdge ? ([frame.toLocal(opts.roadEdge[0]), frame.toLocal(opts.roadEdge[1])] as [Pt, Pt]) : null;
  const floors = design.floors.map((f) => {
    const parts: FloorParts = { tris: {}, mullions: [] };
    if (opts.lod === "low") lowFloor(parts, frame, f, type);
    else highFloor(parts, frame, f, style, road);
    return parts;
  });
  const roofParts: FloorParts = { tris: {}, mullions: [] };
  const last = design.floors[design.floors.length - 1];
  if (last && opts.lod !== "low") roof(roofParts, frame, last, style);
  return { floors, roof: roofParts };
}

function materialFor(key: PartKey, type: BuildingTypeId, style: TypeStyle, opts: DesignObjectOptions): THREE.Material {
  const dark = Boolean(opts.dark);
  if (key.startsWith("low-")) {
    const role = key.slice(4) as TextureRole;
    return new THREE.MeshStandardMaterial({
      map: facadeTexture(type, role, dark),
      roughness: 0.75,
      emissive: role === "retail" || dark ? 0xffffff : 0x000000,
      emissiveMap: role === "retail" || dark ? facadeTexture(type, role, dark, true) : null,
      emissiveIntensity: role === "retail" ? 0.6 : 0.35,
    });
  }
  const color = new THREE.Color(style.colors[key as MaterialKey]);
  if (opts.tint && (key === "wall" || key === "slab" || key === "frame")) color.lerp(new THREE.Color(opts.tint), 0.35);
  if (dark && key !== "glass" && key !== "shopfront" && key !== "pool") color.multiplyScalar(0.75);
  switch (key) {
    case "glass":
      return new THREE.MeshStandardMaterial({
        color,
        roughness: 0.18,
        metalness: 0.45,
        emissive: dark ? new THREE.Color(0xffc27a) : new THREE.Color(0x000000),
        emissiveIntensity: dark ? 0.16 : 0,
      });
    case "shopfront":
      return new THREE.MeshStandardMaterial({ color, roughness: 0.3, emissive: new THREE.Color(0xffb45e), emissiveIntensity: dark ? 0.9 : 0.45 });
    case "balustrade":
      return new THREE.MeshStandardMaterial({ color, roughness: 0.1, transparent: true, opacity: 0.35, depthWrite: false, side: THREE.DoubleSide });
    case "pool":
      return new THREE.MeshStandardMaterial({ color, roughness: 0.08, metalness: 0.1 });
    default:
      return new THREE.MeshStandardMaterial({ color, roughness: 0.85 });
  }
}

/** The front and two sides of a unit box, facing +z; mullions never show their back, top or bottom. */
function mullionGeometry(): THREE.BufferGeometry {
  const b = new Bucket();
  const p = (x: number, y: number, z: number): V3 => [x, y, z];
  quad(b, p(-0.5, -0.5, 0.5), p(0.5, -0.5, 0.5), p(0.5, 0.5, 0.5), p(-0.5, 0.5, 0.5));
  quad(b, p(0.5, -0.5, 0.5), p(0.5, -0.5, -0.5), p(0.5, 0.5, -0.5), p(0.5, 0.5, 0.5));
  quad(b, p(-0.5, -0.5, -0.5), p(-0.5, -0.5, 0.5), p(-0.5, 0.5, 0.5), p(-0.5, 0.5, -0.5));
  return toGeometry(b);
}

function toGeometry(b: Bucket): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(b.pos, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(b.nor, 3));
  if (b.uv.length) geo.setAttribute("uv", new THREE.Float32BufferAttribute(b.uv, 2));
  geo.computeBoundingSphere();
  return geo;
}

/**
 * The design as a lit 3D building styled by its type. One merged mesh per material plus one
 * instanced mesh of mullions, so draw calls stay low. Free it with disposeDesignObject.
 */
export function buildDesignObject(
  design: Design,
  buildingType: BuildingTypeId,
  plotRing: LngLat[],
  opts: DesignObjectOptions = {},
): THREE.Group {
  const style = styleFor(buildingType);
  const { floors, roof: roofParts } = facadeParts(design, buildingType, plotRing, opts);
  const all = [...floors, roofParts];
  const group = new THREE.Group();
  group.name = "design";

  const merged = new Map<PartKey, Bucket>();
  for (const parts of all) {
    for (const [key, b] of Object.entries(parts.tris) as [PartKey, Bucket][]) {
      const m = merged.get(key) ?? new Bucket();
      // Chunked push keeps large towers clear of the argument-count limit.
      for (const [from, to] of [
        [b.pos, m.pos],
        [b.nor, m.nor],
        [b.uv, m.uv],
      ] as const)
        for (let i = 0; i < from.length; i += 30000) to.push(...from.slice(i, i + 30000));
      merged.set(key, m);
    }
  }
  for (const [key, b] of merged) {
    if (!b.pos.length) continue;
    const mesh = new THREE.Mesh(toGeometry(b), materialFor(key, buildingType, style, opts));
    mesh.name = `facade-${key}`;
    if (key === "balustrade") mesh.renderOrder = 1;
    group.add(mesh);
  }

  const mullions = all.flatMap((p) => p.mullions);
  if (mullions.length) {
    const mesh = new THREE.InstancedMesh(mullionGeometry(), materialFor("frame", buildingType, style, opts), mullions.length);
    mullions.forEach((m, i) => mesh.setMatrixAt(i, m));
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
    mesh.name = "facade-mullions";
    group.add(mesh);
  }
  return group;
}

/** Frees geometries and materials made by buildDesignObject. Shared textures stay cached. */
export function disposeDesignObject(root: THREE.Object3D): void {
  root.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.geometry.dispose();
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      mats.forEach((m: THREE.Material) => m.dispose());
      if (o instanceof THREE.InstancedMesh) o.dispose();
    }
  });
}
