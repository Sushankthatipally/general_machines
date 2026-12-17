/**
 * The engine result as the model sees it: numbers, rules with their source clauses, design
 * checks. No polygons or slices, to keep it small and to keep the model off geometry.
 */
import { explainLimits } from "../explain";
import { PERMITS_NOTE, permitsFor } from "../permits";
import { defaultAssumptions } from "../rules/evaluate";
import { USES, type UseProfile } from "../rules/y8";
import type { Design, EngineResult, PlotInput } from "../types";

function design(d: Design, counts: UseProfile["counts"]) {
  return {
    id: d.id,
    name: d.name,
    regime: d.regime,
    floors: d.floors.length,
    heightM: d.heightM,
    totalFloorAreaSqm: d.totalFloorAreaSqm,
    footprintSqm: d.footprintSqm,
    far: Math.round(d.far * 100) / 100,
    openSpaceSqm: d.openSpaceSqm,
    ...(counts === "units" ? { units: d.units } : {}),
    ...(d.rooms !== undefined ? { rooms: d.rooms } : {}),
    ...(d.retailSqm !== undefined ? { retailSqm: d.retailSqm } : {}),
    parkingSpaces: d.parkingSpaces,
    passes: d.passes,
    ...(d.failReason ? { failReason: d.failReason } : {}),
    checks: d.checks.map((c) => ({
      ruleId: c.ruleId,
      status: c.status,
      actual: c.actual,
      limit: c.limit,
      ...(c.binding ? { binding: true } : {}),
      ...(c.note ? { note: c.note } : {}),
    })),
  };
}

export function buildContext(input: PlotInput, result: EngineResult, designId?: string) {
  const plot = {
    roads: input.roads.map((r) => ({ edgeIndex: r.edgeIndex, widthM: r.widthM, ...(r.roadName ? { name: r.roadName } : {}) })),
    buildingType: USES[input.buildingType].label,
    rulesSwitchedOff: input.disabledRules,
    assumptions: { ...defaultAssumptions(input.buildingType), ...input.assumptions },
  };
  if (!result.ok) return { plot, error: result.error.message };

  const counts = USES[input.buildingType].counts;
  const here = new Map(result.rules.map((r) => [r.ruleId, r]));
  const selected = result.designs.find((d) => d.id === designId) ?? result.designs[0];
  return {
    plot: { areaSqm: result.metrics.plotAreaSqm, ...plot },
    /** The design on the user's screen. Answer about this one unless asked about another. */
    selectedDesign: selected?.name ?? null,
    metrics: result.metrics,
    warnings: result.warnings,
    envelopes: Object.values(result.envelopes).map((e) => ({
      regime: e.regime,
      available: e.available,
      ...(e.unavailableReason ? { unavailableReason: e.unavailableReason } : {}),
      maxHeightM: e.maxHeightM,
    })),
    rules: result.ruleRecords.map((r) => {
      const res = here.get(r.id);
      return {
        id: r.id,
        nameEn: r.nameEn,
        nameTh: r.nameTh,
        rule: r.valueText,
        whatItDoes: r.whatItDoes,
        toggleable: r.toggleable,
        source: `${r.source.document}, ${r.source.clause}`,
        confidence: r.confidence,
        ...(res ? { onThisPlot: { status: res.status, value: res.valueText, ...(res.detail ? { detail: res.detail } : {}) } } : {}),
      };
    }),
    /** Why each limit binds, from the explainer. Prefer these over your own reasoning. */
    whyThisLimit: explainLimits(result, input).map((e) => ({
      topic: e.topic,
      ...(e.designId ? { designId: e.designId } : {}),
      ruleId: e.ruleId,
      text: e.text,
    })),
    designs: result.designs.map((d) => design(d, counts)),
    envelopeReference: { ...design(result.reference, counts), note: "Fills the whole legal envelope. For comparison only, not a design." },
    /** Typical approvals for the selected design, from the permits list. */
    permits: {
      design: selected?.name ?? null,
      note: PERMITS_NOTE,
      steps: permitsFor(result, input, selected?.id).map((s) => ({ title: s.title, applies: s.applies, reason: s.reason, agency: s.agency })),
    },
  };
}

/** What the model sees before there is a plot: only that it can make one. */
export function noPlotContext() {
  return { plot: null, note: "No plot yet. The user can make one with create_plot, or draw one on the map." };
}
