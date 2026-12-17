/** Map points for the "show on map" layer. Pure. */
import type { CategoryId, SiteContext } from "./types";

export interface ContextPointProps {
  id: string;
  category: CategoryId | "flood";
  name: string;
  detail?: string;
  colour?: string;
  walkMin?: number;
  walkM?: number;
  /** True for the nearest three of a category (draw these stronger). */
  nearest: boolean;
}

export interface ContextFeatureCollection {
  type: "FeatureCollection";
  features: { type: "Feature"; properties: ContextPointProps; geometry: { type: "Point"; coordinates: [number, number] } }[];
}

/** Every place within the radius, the nearest stations, and the nearest flood cell when there is one. */
export function contextGeoJSON(ctx: SiteContext): ContextFeatureCollection {
  const features: ContextFeatureCollection["features"] = [];
  const seen = new Set<string>();
  for (const c of ctx.categories) {
    const top = new Set(c.nearest.map((p) => p.id));
    for (const p of [...c.nearest, ...c.within]) {
      if (seen.has(p.id)) continue;
      seen.add(p.id);
      features.push({
        type: "Feature",
        properties: {
          id: p.id,
          category: c.id,
          name: p.name,
          ...(p.detail ? { detail: p.detail } : {}),
          ...(p.colour ? { colour: p.colour } : {}),
          walkMin: p.walkMin,
          walkM: Math.round(p.walkM),
          nearest: top.has(p.id),
        },
        geometry: { type: "Point", coordinates: [p.lng, p.lat] },
      });
    }
  }
  const f = ctx.flood;
  if (f?.nearest) {
    features.push({
      type: "Feature",
      properties: { id: "flood/nearest", category: "flood", name: `Flagged as likely flooded, ${f.observed}`, nearest: true },
      geometry: { type: "Point", coordinates: f.nearest },
    });
  }
  return { type: "FeatureCollection", features };
}
