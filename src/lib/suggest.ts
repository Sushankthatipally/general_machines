/**
 * "What can I build here": runs the engine once per building type and ranks the results.
 */
import { computeFeasibility } from "./engine";
import { BUILDING_TYPES, USES } from "./rules/y8";
import type { BuildingTypeId, Design, DesignId, PlotInput, RuleId } from "./types";

export interface UseSuggestion {
  buildingType: BuildingTypeId;
  label: string;
  /** True when the best design for this type passes every check. */
  passes: boolean;
  designId?: DesignId;
  floorAreaSqm: number;
  floors: number;
  heightM: number;
  /** Homes, or rooms for a hotel; 0 for an office. */
  count: number;
  countLabel: "units" | "rooms" | null;
  /** Rule that limits the floor area for this type on this plot. */
  limitRuleId?: RuleId;
  /** One line on what limits or blocks this type here, starting with its label. */
  reason: string;
}

const lowerFirst = (s: string) => (s.length > 1 && s[1] === s[1].toLowerCase() ? s[0].toLowerCase() + s.slice(1) : s);

function suggestOne(input: PlotInput, type: BuildingTypeId): UseSuggestion {
  const use = USES[type];
  const countLabel = use.counts === "none" ? null : use.counts;
  const r = computeFeasibility({ ...input, buildingType: type });
  if (!r.ok) {
    return { buildingType: type, label: use.label, passes: false, floorAreaSqm: 0, floors: 0, heightM: 0, count: 0, countLabel, reason: `${use.label}: ${lowerFirst(r.error.message)}` };
  }
  const passing = r.designs.filter((d) => d.passes);
  const pool = passing.length ? passing : r.designs;
  const best = pool.reduce<Design | undefined>((a, d) => (!a || d.totalFloorAreaSqm > a.totalFloorAreaSqm ? d : a), undefined);
  const why = best && !best.passes ? best.failReason : r.metrics.maxFloorAreaReason;
  return {
    buildingType: type,
    label: use.label,
    passes: !!best?.passes,
    ...(best ? { designId: best.id } : {}),
    floorAreaSqm: best?.totalFloorAreaSqm ?? 0,
    floors: best?.floors.length ?? 0,
    heightM: best?.heightM ?? 0,
    count: use.counts === "rooms" ? (best?.rooms ?? 0) : (best?.units ?? 0),
    countLabel,
    ...(r.metrics.maxFloorAreaRuleId ? { limitRuleId: r.metrics.maxFloorAreaRuleId } : {}),
    reason: `${use.label}: ${lowerFirst(why ?? "no design fits")}`,
  };
}

/** Every building type for this plot, passing ones first, then by floor area. */
export function suggestUses(input: PlotInput): UseSuggestion[] {
  return BUILDING_TYPES.map((t) => suggestOne(input, t)).sort(
    (a, b) => Number(b.passes) - Number(a.passes) || b.floorAreaSqm - a.floorAreaSqm,
  );
}
