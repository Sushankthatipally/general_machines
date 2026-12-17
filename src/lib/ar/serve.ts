/**
 * Builds a design's GLB from a share code. Used by the /api/ar route so phones can
 * open the model from a real URL (Android Scene Viewer cannot read blob: URLs).
 */
import { computeFeasibility } from "../engine";
import { decodeInput } from "../share";
import type { DesignId } from "../types";
import { buildArScene, exportGlb, REAL_SCALE, roadEdgeOf, TABLETOP_SCALE } from "./model";

export type ArScale = "real" | "tabletop";

export interface ArQuery {
  code: string;
  designId: DesignId;
  scale: ArScale;
  envelope: boolean;
}

const DESIGN_IDS: DesignId[] = ["tower-podium", "slab", "envelope-reference"];

/** Reads p, design, scale (real or tabletop, default tabletop) and env (0 or 1). Null if anything is off. */
export function parseArQuery(params: URLSearchParams): ArQuery | null {
  const code = params.get("p");
  const designId = params.get("design") as DesignId | null;
  const scale = params.get("scale") ?? "tabletop";
  const env = params.get("env") ?? "0";
  if (!code || !designId || !DESIGN_IDS.includes(designId)) return null;
  if (scale !== "real" && scale !== "tabletop") return null;
  if (env !== "0" && env !== "1") return null;
  return { code, designId, scale, envelope: env === "1" };
}

export type GlbResult = { ok: true; glb: ArrayBuffer } | { ok: false; status: 400 | 404; message: string };

export async function glbForShareCode(q: ArQuery): Promise<GlbResult> {
  const input = decodeInput(q.code);
  if (!input) return { ok: false, status: 400, message: "The plot code is not valid." };
  const result = computeFeasibility(input);
  if (!result.ok) return { ok: false, status: 400, message: result.error.message };
  const design = [...result.designs, result.reference].find((d) => d.id === q.designId);
  if (!design || !design.floors.length) return { ok: false, status: 404, message: "This plot has no such design." };
  const root = buildArScene(design, input.ring, {
    scale: q.scale === "real" ? REAL_SCALE : TABLETOP_SCALE,
    envelope: q.envelope ? result.envelopes[design.regime] : undefined,
    buildingType: input.buildingType,
    roadEdge: roadEdgeOf(input.ring, input.roads),
  });
  return { ok: true, glb: await exportGlb(root) };
}
