/** The plot numbers shown beside a render, so the client sees the picture and the figures together. */
import { translate, typeName, type Locale } from "@/lib/i18n";
import { USES } from "@/lib/rules/y8";
import type { Design, PlotInput } from "@/lib/types";

export interface Fact {
  label: string;
  value: string;
  /** The road line: long, so it takes a whole row on phones. */
  wide?: boolean;
}

const n0 = (x: number) => Math.round(x).toLocaleString("en-US");

export function renderFacts(design: Design, input: PlotInput, locale: Locale = "en"): Fact[] {
  const t = (key: Parameters<typeof translate>[1], vars?: Record<string, string | number>) => translate(locale, key, vars);
  const use = USES[input.buildingType];
  const facts: Fact[] = [
    { label: t("render.fact.type"), value: typeName(input.buildingType, locale) },
    { label: t("render.fact.floors"), value: String(design.floors.length) },
    { label: t("render.fact.height"), value: t("render.fact.metres", { n: +design.heightM.toFixed(1) }) },
    { label: t("render.fact.floorArea"), value: t("render.fact.sqm", { n: n0(design.totalFloorAreaSqm) }) },
  ];
  if (use.counts === "units") facts.push({ label: t("render.fact.units"), value: n0(design.units) });
  if (use.counts === "rooms" && design.rooms) facts.push({ label: t("render.fact.rooms"), value: n0(design.rooms) });
  if (design.retailSqm) facts.push({ label: t("render.fact.shops"), value: t("render.fact.sqm", { n: n0(design.retailSqm) }) });
  const roads = input.roads.filter((r) => r.widthM > 0);
  facts.push({
    label: t(roads.length > 1 ? "render.fact.roads" : "render.fact.road"),
    value: roads.length
      ? roads.map((r) => t("render.fact.roadValue", { name: r.roadName ?? t("render.fact.roadUnnamed"), width: +r.widthM.toFixed(1) })).join("; ")
      : t("render.fact.noRoad"),
    wide: true,
  });
  return facts;
}
