/**
 * Local tangent-plane frame in metres, centred on the plot.
 *
 * Equirectangular with the WGS84 ellipsoid's local radii at the centre latitude
 * (meridian radius for north, prime vertical radius for east). At plot scale
 * (under 1 km) the distortion is far below 0.1%.
 */
import type { LngLat } from "../types";
import type { Pt } from "./shape";

const A = 6378137; // WGS84 semi-major axis, m
const E2 = 0.00669437999014; // WGS84 first eccentricity squared
const RAD = Math.PI / 180;

export interface Frame {
  origin: LngLat;
  toLocal(p: LngLat): Pt;
  toLngLat(p: Pt): LngLat;
}

export function makeFrame(ring: LngLat[]): Frame {
  let lng0 = 0;
  let lat0 = 0;
  for (const [lng, lat] of ring) {
    lng0 += lng;
    lat0 += lat;
  }
  lng0 /= ring.length || 1;
  lat0 /= ring.length || 1;

  const s = Math.sin(lat0 * RAD);
  const w = Math.sqrt(1 - E2 * s * s);
  const n = A / w; // prime vertical radius
  const m = (A * (1 - E2)) / (w * w * w); // meridian radius
  const kx = n * Math.cos(lat0 * RAD) * RAD; // metres per degree of longitude
  const ky = m * RAD; // metres per degree of latitude

  return {
    origin: [lng0, lat0],
    toLocal: ([lng, lat]) => ({ x: (lng - lng0) * kx, y: (lat - lat0) * ky }),
    toLngLat: ({ x, y }) => [lng0 + x / kx, lat0 + y / ky],
  };
}
