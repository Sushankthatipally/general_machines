/**
 * Placing our geometry on Google Photorealistic 3D Tiles.
 *
 * The tiles are re-centred so the plot frame centre sits at the scene origin. In that
 * frame the 3d-tiles-renderer library uses +X west, +Y up and +Z north. Our geometry
 * works in metres east and north of the same centre, so a point (east, north) at height
 * h goes to (-east, h, north). At plot scale the flat frame and the curved Earth differ
 * by well under a centimetre.
 */
import { MathUtils, Plane, Vector3, type Ray } from "three";
import { makeFrame, type Frame } from "../geometry/frame";
import type { LngLat } from "../types";

const RAD = Math.PI / 180;

export interface EarthOrigin {
  lng: number;
  lat: number;
  lonRad: number;
  latRad: number;
}

/** The point the tiles are centred on: the same centre the engine's metric frame uses. */
export function earthOrigin(ring: LngLat[]): EarthOrigin {
  const [lng, lat] = makeFrame(ring).origin;
  return { lng, lat, lonRad: lng * RAD, latRad: lat * RAD };
}

/** Scene position of a lng/lat point at a height in metres. */
export function toScene(frame: Frame, p: LngLat, heightM: number): Vector3 {
  const { x, y } = frame.toLocal(p);
  return new Vector3(-x, heightM, y);
}

/** The lng/lat under a scene point (x, z), the inverse of toScene. */
export function fromScene(frame: Frame, x: number, z: number): LngLat {
  return frame.toLngLat({ x: -x, y: z });
}

/**
 * Scene (x, z) of a plot's own frame centre, in a scene centred elsewhere. The tiles stay centred where
 * the view opened; a corner drag moves the plot centre a little, and the overlay shifts by this instead.
 */
export function plotOffset(sceneFrame: Frame, ring: LngLat[]): { x: number; z: number } {
  const v = toScene(sceneFrame, makeFrame(ring).origin, 0);
  return { x: v.x, z: v.z };
}

/** Where a ray meets the flat ground at height groundY, or null when it points at the sky. */
export function groundPoint(ray: Ray, groundY: number): Vector3 | null {
  return ray.intersectPlane(new Plane(new Vector3(0, 1, 0), -groundY), new Vector3());
}

/**
 * Heights a real ground can have in the tiles frame, whose origin is on the ellipsoid under the
 * plot: the geoid sits within about 110 m of it and no city is higher than this. Hits outside
 * come from coarse early tiles, whose flat facets cut kilometres under the surface.
 */
const GROUND_MIN_M = -150;
const GROUND_MAX_M = 6000;

/**
 * Ground height from rays cast straight down over the plot. The lowest plausible hit wins,
 * since higher hits land on trees or an existing building. Null when no ray found real ground.
 */
export function groundFromHits(ys: (number | null)[]): number | null {
  let min: number | null = null;
  for (const y of ys) {
    if (y === null || y < GROUND_MIN_M || y > GROUND_MAX_M) continue;
    if (min === null || y < min) min = y;
  }
  return min;
}

/** The opening view looks down this many degrees and leaves this much room around the design. */
const VIEW_PITCH_DEG = 35;
const VIEW_MARGIN = 1.25;

/**
 * A camera that frames the plot and a design of the given height with room to spare, looking
 * about 35 degrees down from the facing side. Points are scene (x, z) metres. The distance fits
 * a sphere around plot and design into the narrower of the two fields of view.
 */
export function fitView(
  footprint: { x: number; y: number }[],
  topM: number,
  groundY: number,
  fovDeg: number,
  aspect: number,
  facing: { x: number; y: number },
): { position: Vector3; target: Vector3 } {
  const pts = footprint.length ? footprint : [{ x: 0, y: 0 }];
  const cx = pts.reduce((a, p) => a + p.x, 0) / pts.length;
  const cz = pts.reduce((a, p) => a + p.y, 0) / pts.length;
  const halfWidth = Math.max(10, ...pts.map((p) => Math.hypot(p.x - cx, p.y - cz)));
  const target = new Vector3(cx, groundY + topM / 2, cz);
  const radius = Math.hypot(halfWidth, topM / 2);
  const vFov = MathUtils.degToRad(fovDeg);
  const hFov = 2 * Math.atan(Math.tan(vFov / 2) * aspect);
  const dist = (radius * VIEW_MARGIN) / Math.sin(Math.min(vFov, hFov) / 2);
  const pitch = MathUtils.degToRad(VIEW_PITCH_DEG);
  const flat = dist * Math.cos(pitch);
  const len = Math.hypot(facing.x, facing.y) || 1;
  const position = new Vector3(
    target.x + (facing.x / len) * flat,
    target.y + dist * Math.sin(pitch),
    target.z + (facing.y / len) * flat,
  );
  return { position, target };
}
