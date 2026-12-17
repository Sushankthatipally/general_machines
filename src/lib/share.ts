/**
 * Compact, URL-safe encoding of a PlotInput, for share links, the AR model URL and QR codes.
 * Owned by the controller. Shape: base64url(JSON) of a short-key object, versioned.
 */
import { BUILDING_TYPES } from "./rules/y8";
import type { BuildingTypeId, LngLat, PlotInput, RoadEdge, WidthSource } from "./types";

const VERSION = 1;

interface Packed {
  v: number;
  r: number[]; // flat lng,lat pairs rounded to 7 decimals (about 1 cm)
  e: [number, number, string, string?][]; // edgeIndex, widthM, widthSource, roadName
  t: BuildingTypeId;
  d?: string[];
  a?: PlotInput["assumptions"];
}

const round7 = (x: number) => Math.round(x * 1e7) / 1e7;

function toBase64Url(s: string): string {
  const b64 = typeof btoa === "function" ? btoa(unescape(encodeURIComponent(s))) : Buffer.from(s, "utf8").toString("base64");
  return b64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(s: string): string {
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4);
  return typeof atob === "function" ? decodeURIComponent(escape(atob(b64))) : Buffer.from(b64, "base64").toString("utf8");
}

export function encodeInput(input: PlotInput): string {
  const packed: Packed = {
    v: VERSION,
    r: input.ring.flatMap(([lng, lat]) => [round7(lng), round7(lat)]),
    e: input.roads.map((r) => (r.roadName ? [r.edgeIndex, r.widthM, r.widthSource, r.roadName] : [r.edgeIndex, r.widthM, r.widthSource])),
    t: input.buildingType,
    ...(input.disabledRules.length ? { d: input.disabledRules } : {}),
    ...(input.assumptions && Object.keys(input.assumptions).length ? { a: input.assumptions } : {}),
  };
  return toBase64Url(JSON.stringify(packed));
}

const SOURCES: WidthSource[] = ["osm-width", "osm-lanes", "road-class", "manual"];
const TYPES: readonly BuildingTypeId[] = BUILDING_TYPES;

/** Returns null for anything malformed. Never throws. */
export function decodeInput(code: string): PlotInput | null {
  try {
    if (!code || code.length > 8000) return null;
    const p = JSON.parse(fromBase64Url(code)) as Packed;
    if (p.v !== VERSION || !Array.isArray(p.r) || p.r.length < 6 || p.r.length % 2 !== 0 || p.r.length > 400) return null;
    if (!p.r.every((x) => typeof x === "number" && Number.isFinite(x))) return null;
    const ring: LngLat[] = [];
    for (let i = 0; i < p.r.length; i += 2) ring.push([p.r[i], p.r[i + 1]]);
    if (!ring.every(([lng, lat]) => lng >= -180 && lng <= 180 && lat >= -90 && lat <= 90)) return null;
    if (!TYPES.includes(p.t)) return null;
    const roads: RoadEdge[] = [];
    for (const e of p.e ?? []) {
      const [edgeIndex, widthM, widthSource, roadName] = e;
      if (!Number.isInteger(edgeIndex) || typeof widthM !== "number" || !SOURCES.includes(widthSource as WidthSource)) return null;
      // A crafted link can name an edge the plot does not have or a silly width: drop that road, keep the plot.
      // Width 0 is kept: the UI uses it for a road edge still waiting for a width.
      if (edgeIndex < 0 || edgeIndex >= ring.length || !(widthM >= 0 && widthM <= 200)) continue;
      roads.push({ edgeIndex, widthM, widthSource: widthSource as WidthSource, ...(typeof roadName === "string" ? { roadName } : {}) });
    }
    const disabledRules = Array.isArray(p.d) ? p.d.filter((x): x is string => typeof x === "string").slice(0, 50) : [];
    return { ring, roads, buildingType: p.t, disabledRules, ...(p.a && typeof p.a === "object" ? { assumptions: p.a } : {}) };
  } catch {
    return null;
  }
}
