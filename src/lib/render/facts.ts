/** The plot numbers shown beside a render, so the client sees the picture and the figures together. */
import { USES } from "@/lib/rules/y8";
import type { Design, PlotInput } from "@/lib/types";

export interface Fact {
  label: string;
  value: string;
}

const n0 = (x: number) => Math.round(x).toLocaleString("en-US");

export function renderFacts(design: Design, input: PlotInput): Fact[] {
  const use = USES[input.buildingType];
  const facts: Fact[] = [
    { label: "Building type", value: use.label },
    { label: "Floors", value: String(design.floors.length) },
    { label: "Height", value: `${+design.heightM.toFixed(1)} m` },
    { label: "Floor area", value: `${n0(design.totalFloorAreaSqm)} sqm` },
  ];
  if (use.counts === "units") facts.push({ label: "Units", value: n0(design.units) });
  if (use.counts === "rooms" && design.rooms) facts.push({ label: "Rooms", value: n0(design.rooms) });
  if (design.retailSqm) facts.push({ label: "Shops", value: `${n0(design.retailSqm)} sqm` });
  const roads = input.roads.filter((r) => r.widthM > 0);
  facts.push({
    label: roads.length > 1 ? "Roads" : "Road",
    value: roads.length ? roads.map((r) => `${r.roadName ?? "Road"}, ${+r.widthM.toFixed(1)} m wide`).join("; ") : "None marked",
  });
  return facts;
}
