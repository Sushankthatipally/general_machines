/**
 * Engine entry point. The UI calls only computeFeasibility.
 * Pure: (plot, roads, building type, rule toggles) -> rules, envelopes, designs, checks.
 */
import { makeFrame, type Frame } from "./geometry/frame";
import { buildFrontages } from "./geometry/frontage";
import { preparePlot } from "./geometry/plot";
import { generateDesigns } from "./design/generate";
import { DEFAULT_UNIT_MIX, cleanMix } from "./design/units";
import { shapeCentroid, toMulti, type Shape } from "./geometry/shape";
import {
  defaultAssumptions,
  buildEnvelope,
  evaluateRules,
  floorAreaCap,
  frontageStatus,
  makeSlicers,
  nearestStation,
  openSpaceNeeds,
  type Context,
  type LocalEnvelope,
} from "./rules/evaluate";
import { RULES, USES } from "./rules/y8";
import type { EngineResult, Envelope, MultiPolygon, PlotInput, Regime } from "./types";

export function shapeToLngLat(frame: Frame, s: Shape): MultiPolygon {
  return toMulti(s).map((poly) => poly.map((ring) => ring.map((p) => frame.toLngLat(p))));
}

function toEnvelope(frame: Frame, e: LocalEnvelope): Envelope {
  return {
    regime: e.regime,
    available: e.available,
    ...(e.unavailableReason ? { unavailableReason: e.unavailableReason } : {}),
    slices: e.slices.map((s) => ({ heightM: s.heightM, polygons: shapeToLngLat(frame, s.shape), areaSqm: Math.round(s.areaSqm) })),
    maxHeightM: e.maxHeightM,
  };
}

export function computeFeasibility(input: PlotInput): EngineResult {
  const n = input.ring.length;
  const frame = makeFrame(input.ring);
  const prepared = preparePlot(input.ring.map((p) => frame.toLocal(p)));
  if (!prepared.ok) return { ok: false, error: prepared.error };
  const plot = prepared.plot;

  const bad = input.roads.filter(
    (r) => !Number.isInteger(r.edgeIndex) || r.edgeIndex < 0 || r.edgeIndex >= n || !Number.isFinite(r.widthM) || r.widthM < 0,
  );
  if (bad.length) {
    return {
      ok: false,
      error: {
        code: "invalid-road-edge",
        message: "A road edge is not on the plot or has no valid width.",
        edges: bad.map((r) => r.edgeIndex).filter((i) => Number.isInteger(i) && i >= 0 && i < n),
      },
    };
  }

  const ctx: Context = {
    plot,
    frontages: buildFrontages(plot, input.roads),
    roadEdges: new Set(input.roads.map((r) => r.edgeIndex)),
    buildingType: input.buildingType,
    disabled: new Set(input.disabledRules),
    assumptions: { ...defaultAssumptions(input.buildingType), ...input.assumptions },
    station: nearestStation(frame.toLngLat(shapeCentroid(plot.shape))),
  };
  // Unit mix: the user's if usable, else one average size if that is all they set, else the default mix.
  let mixWarning: string | undefined;
  if (USES[input.buildingType].counts === "units") {
    if (input.unitMix) {
      ctx.unitMix = cleanMix(input.unitMix) ?? DEFAULT_UNIT_MIX;
      if (ctx.unitMix === DEFAULT_UNIT_MIX) mixWarning = "The unit mix has no usable entries, so the default mix is used.";
    } else if (input.assumptions?.avgUnitSqm === undefined) {
      ctx.unitMix = DEFAULT_UNIT_MIX;
    }
  }

  const plotAreaSqm = Math.round(plot.areaSqm);
  const status = frontageStatus(ctx);
  const slicers = makeSlicers(ctx);
  const local: Record<Regime, LocalEnvelope> = {
    "low-rise": buildEnvelope(ctx, "low-rise", slicers["low-rise"], status),
    "high-rise": buildEnvelope(ctx, "high-rise", slicers["high-rise"], status),
  };
  const cap = floorAreaCap(ctx, plotAreaSqm, status);
  const needs = openSpaceNeeds(plotAreaSqm, cap.sqm, 0, input.buildingType);
  const { designs, reference } = generateDesigns(ctx, { plotAreaSqm, slicers, envelopes: local, status }, (sh) =>
    shapeToLngLat(frame, sh),
  );

  const warnings: string[] = [];
  if (mixWarning) warnings.push(mixWarning);
  if (!ctx.frontages.length) warnings.push("Pick the road your plot faces. Road rules are not applied yet.");
  if (status.ok) warnings.push("Check by hand that the frontage road runs to another public road of 10 m or more.");

  const available = (r: Regime) => local[r].available && local[r].slices.length > 0;
  return {
    ok: true,
    metrics: {
      plotAreaSqm,
      maxFloorAreaSqm: cap.sqm,
      maxFloorAreaReason: cap.reason,
      maxFloorAreaRuleId: cap.ruleId,
      farCapSqm: cap.farSqm,
      requiredOpenSpaceSqm: Math.round(needs.requiredSqm),
      requiredPermeableSqm: Math.round(needs.permeableSqm),
      maxHeightM: Math.max(0, ...(["low-rise", "high-rise"] as Regime[]).filter(available).map((r) => local[r].maxHeightM)),
      regimeAvailable: { "low-rise": available("low-rise"), "high-rise": available("high-rise") },
    },
    ruleRecords: RULES.filter((r) => r.appliesTo.includes(input.buildingType)),
    rules: evaluateRules(ctx, plotAreaSqm, status),
    envelopes: { "low-rise": toEnvelope(frame, local["low-rise"]), "high-rise": toEnvelope(frame, local["high-rise"]) },
    designs,
    reference,
    warnings,
  };
}
