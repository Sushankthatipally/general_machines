/**
 * "What can I build here": runs the engine once per building type and ranks the results.
 */
import { computeFeasibility } from "./engine";
import { contextFor, explainLimits } from "./explain";
import { nearStation, stationText, widestRoadM } from "./rules/evaluate";
import { BUILDING_TYPES, USES, Y8, commerceCapSqm, officeCapSqm } from "./rules/y8";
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

/** What a nearby station allows that this road alone would not (clause 15 (8), (11), (12)), or null. */
function stationUnlock(type: BuildingTypeId, roadM: number): string | null {
  if (type === "hotel" && roadM < Y8.hotel.roadM) return `over ${Y8.hotel.maxRooms} rooms allowed`;
  if (type === "office" && officeCapSqm(roadM) < Y8.officeTiers[0].maxSqm) return `up to ${Y8.officeTiers[0].maxSqm.toLocaleString("en-US")} sqm allowed`;
  if (type === "mixed-use" && Number.isFinite(commerceCapSqm(roadM))) return "no shop size limit";
  return null;
}

function suggestOne(input: PlotInput, type: BuildingTypeId): UseSuggestion {
  const use = USES[type];
  const countLabel = use.counts === "none" ? null : use.counts;
  const inp = { ...input, buildingType: type };
  const r = computeFeasibility(inp);
  if (!r.ok) {
    return { buildingType: type, label: use.label, passes: false, floorAreaSqm: 0, floors: 0, heightM: 0, count: 0, countLabel, reason: `${use.label}: ${lowerFirst(r.error.message)}` };
  }
  const passing = r.designs.filter((d) => d.passes);
  const pool = passing.length ? passing : r.designs;
  const best = pool.reduce<Design | undefined>((a, d) => (!a || d.totalFloorAreaSqm > a.totalFloorAreaSqm ? d : a), undefined);

  let parts: string[];
  if (!best?.passes) {
    parts = [best?.failReason ?? "No design fits."];
  } else {
    const ctx = contextFor(inp);
    const unlock = ctx && nearStation(ctx) ? stationUnlock(type, widestRoadM(ctx)) : null;
    // Below the cap, the design itself says what stopped it (height, setbacks); at the cap, the cap's reason.
    const cap = r.metrics.maxFloorAreaSqm;
    const belowCap = best.totalFloorAreaSqm < cap - Math.max(30, 0.02 * cap);
    const stop = belowCap
      ? explainLimits(r, inp).find(
          (e) => e.topic === "floor-area" && e.designId === best.id && e.ruleId !== "commerce-floor-area" && e.ruleId !== "serviced-licence",
        )?.text
      : undefined;
    parts = [...(unlock && ctx ? [`${unlock} ${stationText(ctx)}.`] : []), stop ?? r.metrics.maxFloorAreaReason ?? ""].filter(Boolean);
  }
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
    reason: `${use.label}: ${lowerFirst(parts.join(" "))}`,
  };
}

/** Every building type for this plot, passing ones first, then by floor area. */
export function suggestUses(input: PlotInput): UseSuggestion[] {
  return BUILDING_TYPES.map((t) => suggestOne(input, t)).sort(
    (a, b) => Number(b.passes) - Number(a.passes) || b.floorAreaSqm - a.floorAreaSqm,
  );
}
