/**
 * Placing our geometry on Google Photorealistic 3D Tiles.
 *
 * The tiles are re-centred so the plot frame centre sits at the scene origin. In that
 * frame the 3d-tiles-renderer library uses +X west, +Y up and +Z north. Our geometry
 * works in metres east and north of the same centre, so a point (east, north) at height
 * h goes to (-east, h, north). At plot scale the flat frame and the curved Earth differ
 * by well under a centimetre.
 */
import { Vector3 } from "three";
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

/**
 * Ground height from rays cast straight down over the plot. The lowest hit wins, since
 * higher hits land on trees or an existing building. Null when every ray missed.
 */
export function groundFromHits(ys: (number | null)[]): number | null {
  let min: number | null = null;
  for (const y of ys) if (y !== null && (min === null || y < min)) min = y;
  return min;
}
