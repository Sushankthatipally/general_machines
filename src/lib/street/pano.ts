/**
 * Maths for showing a design inside a Google Street View panorama.
 *
 * Scene axes match the AR model: east is +X, up is +Y and north is -Z. The Street View
 * camera sits at the scene origin, CAMERA_HEIGHT_M above the road, so the ground is at
 * y = -CAMERA_HEIGHT_M. Headings are compass degrees, clockwise from north.
 */
import { makeFrame } from "../geometry/frame";
import { bearingDeg, offsetMetres, type Offset } from "../ar/geo";
import type { LngLat } from "../types";

/** Height of the Street View car camera above the road, metres. */
export const CAMERA_HEIGHT_M = 2.5;
/** Panoramas further than this from the road probe do not count. */
export const SEARCH_RADIUS_M = 50;
/** Tile zoom we load: 8 x 4 tiles of 512 px for a 16384 px panorama. */
export const PANO_ZOOM = 3;
/** The zoom at which the panorama is at full size (imageWidth x imageHeight). */
const MAX_ZOOM = 5;
/** Frontages longer than this also get probes near both ends. */
const LONG_FRONTAGE_M = 30;
export const MIN_FOV = 30;
export const MAX_FOV = 90;

const RAD = Math.PI / 180;

/** Hosts the browser key accepts (its referrer restriction). Google refuses every call from anywhere else. */
export const KEY_HOSTS = ["plotline.sushank.dev", "localhost:3005"];

/** Whether Street View can work on this host, so we never call Google where it would refuse. */
export function keyWorksOn(host: string): boolean {
  return KEY_HOSTS.includes(host);
}

export interface PanoLink {
  panoId: string;
  heading: number;
  text?: string;
}

/** The fields of /v1/streetview/metadata we use. */
export interface PanoMeta {
  panoId: string;
  lat: number;
  lng: number;
  /** Compass heading at the centre column of the panorama image. */
  heading: number;
  imageWidth: number;
  imageHeight: number;
  tileWidth: number;
  tileHeight: number;
  date?: string;
  copyright?: string;
  reportProblemLink?: string;
  links: PanoLink[];
}

export interface RoadProbe {
  lat: number;
  lng: number;
  edgeIndex: number;
}

/** Wraps degrees into (-180, 180]. */
export function wrapDeg(d: number): number {
  const w = (((d + 180) % 360) + 360) % 360 - 180;
  return w === -180 ? 180 : w;
}

/**
 * Points on the road centre line in front of each road edge: the edge midpoint pushed out
 * by half the road width (and, on long frontages, points near both ends too). Midpoints of
 * every road come first.
 */
export function roadProbes(ring: LngLat[], roads: { edgeIndex: number; widthM: number }[]): RoadProbe[] {
  const n = ring.length;
  if (n < 3) return [];
  const frame = makeFrame(ring);
  const pts = ring.map((p) => frame.toLocal(p));
  let twiceArea = 0;
  for (let i = 0; i < n; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    twiceArea += a.x * b.y - b.x * a.y;
  }
  const ccw = twiceArea > 0;
  const mids: RoadProbe[] = [];
  const ends: RoadProbe[] = [];
  for (const road of roads) {
    if (road.edgeIndex < 0 || road.edgeIndex >= n) continue;
    const a = pts[road.edgeIndex];
    const b = pts[(road.edgeIndex + 1) % n];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len < 0.01) continue;
    const dir = { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
    // The plot is to the left of a counter-clockwise ring's edges, so outward is to the right.
    const out = ccw ? { x: dir.y, y: -dir.x } : { x: -dir.y, y: dir.x };
    const at = (f: number): RoadProbe => {
      const [lng, lat] = frame.toLngLat({
        x: a.x + dir.x * len * f + (out.x * road.widthM) / 2,
        y: a.y + dir.y * len * f + (out.y * road.widthM) / 2,
      });
      return { lat, lng, edgeIndex: road.edgeIndex };
    };
    mids.push(at(0.5));
    if (len > LONG_FRONTAGE_M) ends.push(at(0.2), at(0.8));
  }
  return [...mids, ...ends];
}

/** Pano ids in probe order, without blanks or repeats, at most `max`. */
export function uniquePanoIds(ids: string[], max: number): string[] {
  const out: string[] = [];
  for (const id of ids) if (id && !out.includes(id) && out.length < max) out.push(id);
  return out;
}

/** The candidate closest to any probe, i.e. the one most squarely in front of a frontage. */
export function choosePano<T extends { lat: number; lng: number }>(candidates: T[], probes: RoadProbe[]): T | null {
  let best: T | null = null;
  let bestD = Infinity;
  for (const c of candidates) {
    for (const p of probes) {
      const o = offsetMetres([p.lng, p.lat], [c.lng, c.lat]);
      const d = Math.hypot(o.east, o.north);
      if (d < bestD) {
        bestD = d;
        best = c;
      }
    }
  }
  return best;
}

/** Where the plot frame's origin (the centre buildArScene builds around) sits, seen from the pano. */
export function plotOffset(pano: LngLat, ring: LngLat[]): Offset {
  return offsetMetres(pano, makeFrame(ring).origin);
}

/** Compass heading from the pano to the plot centre. */
export function headingToPlot(pano: LngLat, ring: LngLat[]): number {
  return bearingDeg(plotOffset(pano, ring));
}

/** Scene position of the design group: plot centre on the ground, camera at the origin. */
export function designPosition(o: Offset): { x: number; y: number; z: number } {
  return { x: o.east, y: -CAMERA_HEIGHT_M, z: -o.north };
}

/**
 * Y rotation for the panorama sphere. The sphere is a three.js SphereGeometry scaled by
 * (-1, 1, 1) so it reads correctly from inside; its texture centre (u = 0.5) then faces
 * heading 270. Turning an object by +a about +Y lowers every heading by a, so this puts the
 * image centre at the pano heading.
 */
export function sphereYawRad(panoHeading: number): number {
  return (270 - panoHeading) * RAD;
}

/** Y rotation (order YXZ) for a camera looking at a compass heading. */
export function cameraYawRad(heading: number): number {
  return -heading * RAD;
}

/** Image size and tile grid of the panorama at a zoom level. */
export function tileGrid(meta: Pick<PanoMeta, "imageWidth" | "imageHeight" | "tileWidth" | "tileHeight">, zoom: number) {
  const f = 2 ** (MAX_ZOOM - zoom);
  const width = Math.round(meta.imageWidth / f);
  const height = Math.round(meta.imageHeight / f);
  return { width, height, cols: Math.ceil(width / meta.tileWidth), rows: Math.ceil(height / meta.tileHeight) };
}

/**
 * Tiles in load order: the band around the horizon first, then nearest the given heading,
 * so what the user looks at fills in first.
 */
export function tileOrder(grid: { cols: number; rows: number }, panoHeading: number, lookHeading: number): { x: number; y: number }[] {
  const centreCol = ((wrapDeg(lookHeading - panoHeading) / 360 + 0.5) * grid.cols) % grid.cols;
  const midRow = (grid.rows - 1) / 2;
  const tiles: { x: number; y: number; score: number }[] = [];
  for (let y = 0; y < grid.rows; y++) {
    for (let x = 0; x < grid.cols; x++) {
      const dc = Math.abs(x + 0.5 - centreCol);
      const colDist = Math.min(dc, grid.cols - dc);
      tiles.push({ x, y, score: Math.abs(y - midRow) * grid.cols + colDist });
    }
  }
  return tiles.sort((a, b) => a.score - b.score).map(({ x, y }) => ({ x, y }));
}

/**
 * Opening view: pitch and vertical field of view that fit the design from its base to its
 * top, seen from the camera height. If the whole height does not fit at the widest view,
 * the base stays in sight and the top is cut.
 */
export function initialView(distanceM: number, heightM: number): { pitchDeg: number; fovDeg: number } {
  const d = Math.max(distanceM, 1);
  const bottom = Math.atan2(-CAMERA_HEIGHT_M, d) / RAD;
  const top = Math.atan2(Math.max(heightM, 1) - CAMERA_HEIGHT_M, d) / RAD;
  const span = (top - bottom) * 1.25;
  const fovDeg = Math.min(MAX_FOV, Math.max(MIN_FOV, span));
  const pitch = span <= MAX_FOV ? (top + bottom) / 2 : bottom + fovDeg / 2 - 6;
  return { pitchDeg: Math.min(60, Math.max(-30, pitch)), fovDeg };
}

/** Narrow screens get a wider vertical view, so at least this much shows side to side. */
const MIN_OPENING_HFOV = 70;

/** Widens a vertical field of view on a narrow (portrait) screen so the street around the design still shows. */
export function fitAspect(fovDeg: number, aspect: number): number {
  const needed = (2 * Math.atan(Math.tan((MIN_OPENING_HFOV * RAD) / 2) / Math.max(aspect, 0.1))) / RAD;
  return Math.min(MAX_FOV, Math.max(fovDeg, needed));
}

/**
 * The links to step to along the road, seen from where the plot is: the one leading most to
 * the left of the plot and the one most to the right.
 */
export function stepLinks(links: PanoLink[], plotHeading: number): { left: PanoLink | null; right: PanoLink | null } {
  let left: PanoLink | null = null;
  let right: PanoLink | null = null;
  let leftScore = Infinity;
  let rightScore = Infinity;
  for (const l of links) {
    const d = wrapDeg(l.heading - plotHeading);
    if (d < 0 && Math.abs(d + 90) < leftScore) {
      leftScore = Math.abs(d + 90);
      left = l;
    } else if (d > 0 && Math.abs(d - 90) < rightScore) {
      rightScore = Math.abs(d - 90);
      right = l;
    }
  }
  return { left, right };
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2024-11" to "Nov 2024"; a bare year stays as it is. */
export function formatPanoDate(date: string | undefined): string | null {
  if (!date) return null;
  const m = /^(\d{4})-(\d{2})$/.exec(date);
  if (!m) return date;
  const month = MONTHS[Number(m[2]) - 1];
  return month ? `${month} ${m[1]}` : m[1];
}
