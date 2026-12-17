/**
 * Maths for placing a design at its real spot through a phone camera.
 *
 * Scene axes match the GLB model: east is +X, up is +Y and north is -Z.
 * The user stands at the origin with the camera at eye height.
 */
import { Euler, Quaternion, Vector3 } from "three";
import { makeFrame } from "../geometry/frame";
import type { LngLat } from "../types";

/** Metres east and north. */
export interface Offset {
  east: number;
  north: number;
}

/** Camera height above the ground, metres. */
export const EYE_HEIGHT_M = 1.6;
/** Beyond this distance the view shows where to walk. */
export const NEAR_M = 300;
/** Beyond this distance walking is not a sensible suggestion. */
const WALKABLE_M = 5000;

const RAD = Math.PI / 180;

/** Metres east and north from `from` to `to`, on a tangent plane at `from`. */
export function offsetMetres(from: LngLat, to: LngLat): Offset {
  const { x, y } = makeFrame([from]).toLocal(to);
  return { east: x, north: y };
}

export function distanceM(o: Offset): number {
  return Math.hypot(o.east, o.north);
}

/** Degrees clockwise from north, 0 to 360. */
export function bearingDeg(o: Offset): number {
  return ((Math.atan2(o.east, o.north) / RAD) % 360 + 360) % 360;
}

const POINTS = ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"];

export function compassPoint(bearing: number): string {
  return POINTS[Math.round((((bearing % 360) + 360) % 360) / 45) % 8];
}

export function formatDistance(m: number): string {
  if (m < 1000) return `${Math.round(m / 10) * 10} m`;
  return `${(m / 1000).toFixed(m < 10_000 ? 1 : 0)} km`;
}

/** What to tell a user who is not at the plot, or null when they are near enough to see it. */
export function siteHint(o: Offset): string | null {
  const d = distanceM(o);
  if (d <= NEAR_M) return null;
  const where = `${formatDistance(d)} ${compassPoint(bearingDeg(o))}`;
  if (d > WALKABLE_M) return `The plot is ${where}. Go to the site to see the building there.`;
  return `Walk ${where}`;
}

/** One device orientation reading, with the iOS compass field when present. */
export interface OrientationReading {
  alpha: number | null;
  beta: number | null;
  gamma: number | null;
  absolute: boolean;
  webkitCompassHeading?: number;
}

/**
 * Alpha measured from north (anticlockwise, as the orientation spec defines it), or null
 * when the reading has no north reference. iOS gives a clockwise compass heading instead;
 * Android gives an absolute alpha from the deviceorientationabsolute event.
 */
export function compassAlpha(r: OrientationReading): number | null {
  if (typeof r.webkitCompassHeading === "number" && Number.isFinite(r.webkitCompassHeading)) {
    return (360 - r.webkitCompassHeading) % 360;
  }
  if (r.absolute && r.alpha !== null) return r.alpha;
  return null;
}

const euler = new Euler();
const toCamera = new Quaternion(-Math.sqrt(0.5), 0, 0, Math.sqrt(0.5)); // -90 degrees about X
const screenTurn = new Quaternion();
const Z = new Vector3(0, 0, 1);

/**
 * Camera rotation for a phone orientation (degrees), with the rear camera looking along -Z
 * when the phone stands upright facing north. `screenDeg` is the screen orientation angle.
 */
export function deviceQuaternion(alpha: number, beta: number, gamma: number, screenDeg: number, out: Quaternion): Quaternion {
  euler.set(beta * RAD, alpha * RAD, -gamma * RAD, "YXZ");
  out.setFromEuler(euler);
  out.multiply(toCamera);
  out.multiply(screenTurn.setFromAxisAngle(Z, -screenDeg * RAD));
  return out;
}

/** Where the model's origin goes, relative to the user's feet, after the manual offset. */
export function modelPosition(plot: Offset, nudge: Offset): { x: number; y: number; z: number } {
  return { x: plot.east + nudge.east, y: 0, z: -(plot.north + nudge.north) };
}

/**
 * Vertical field of view of the camera image as shown on screen. The video fills the
 * screen (object-fit: cover), so one side is cropped. `longSideFovDeg` is the camera's
 * field of view across the long side of its image.
 */
export function cameraFovDeg(viewW: number, viewH: number, videoW: number, videoH: number, longSideFovDeg: number): number {
  const tanLong = Math.tan((longSideFovDeg * RAD) / 2);
  const long = Math.max(videoW, videoH);
  // Half-extent of the video on a plane at distance 1, per pixel of video.
  const perPx = tanLong / (long / 2);
  // Cover: the video is scaled so it fills both sides; the shown height is the smaller of the two fits.
  const scale = Math.max(viewW / videoW, viewH / videoH);
  const shownVideoH = viewH / scale;
  return (2 * Math.atan((shownVideoH / 2) * perPx)) / RAD;
}
