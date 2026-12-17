/** The area with detailed data (buildings, roads, open land, walking routes). Elsewhere only the rules apply. */
import demo from "../../../public/data/demo-area.json";

/** About 1 km of slack around the box. */
const MARGIN_DEG = 0.01;

export const OUTSIDE_NOTE = "Outside the area we have detailed data for; rules still use ย.8.";

export function outsideDemoArea(p: { lng: number; lat: number }): boolean {
  const [w, s, e, n] = demo.bbox;
  return p.lng < w - MARGIN_DEG || p.lng > e + MARGIN_DEG || p.lat < s - MARGIN_DEG || p.lat > n + MARGIN_DEG;
}
