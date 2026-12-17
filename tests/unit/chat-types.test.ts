import { describe, expect, it } from "vitest";
import { buildContext } from "@/lib/chat/context";
import { fallbackAnswer, matchChip, suggestionChips } from "@/lib/chat/fallback";
import { chatRequestSchema } from "@/lib/chat/request";
import { inputChangeSchema, whatIf } from "@/lib/chat/what-if";
import { computeFeasibility } from "@/lib/engine";
import { PRESETS } from "@/lib/presets";
import { BUILDING_TYPES } from "@/lib/rules/y8";
import type { BuildingTypeId, EngineResult } from "@/lib/types";
import { SQ40, input, road } from "./helpers";

type Ok = Extract<EngineResult, { ok: true }>;
const plot = (t: BuildingTypeId) => input(SQ40, [road(0, 12)], { buildingType: t });
function run(t: BuildingTypeId): Ok {
  const r = computeFeasibility(plot(t));
  if (!r.ok) throw new Error(r.error.message);
  return r;
}
const msg = { id: "u", role: "user", parts: [{ type: "text", text: "hi" }] };

describe("chat with every building type", () => {
  it("accepts every building type in requests and what-if changes", () => {
    for (const t of BUILDING_TYPES) {
      expect(chatRequestSchema.safeParse({ messages: [msg], input: plot(t) }).success, t).toBe(true);
      expect(inputChangeSchema.safeParse({ buildingType: t }).success, t).toBe(true);
    }
  });

  it("gives the model rooms for a hotel, retail area for mixed-use and no units for an office", () => {
    const hotel = buildContext(plot("hotel"), run("hotel"));
    if (!("designs" in hotel) || !hotel.designs) throw new Error();
    expect(hotel.designs[0].rooms).toBeGreaterThan(0);
    expect(hotel.designs[0]).not.toHaveProperty("units");
    const mixed = buildContext(plot("mixed-use"), run("mixed-use"));
    if (!("designs" in mixed) || !mixed.designs) throw new Error();
    expect(mixed.designs[0].retailSqm).toBeGreaterThan(0);
    expect(mixed.designs[0].units).toBeGreaterThan(0);
    const office = buildContext(plot("office"), run("office"));
    if (!("designs" in office) || !office.designs) throw new Error();
    expect(office.designs[0]).not.toHaveProperty("units");
    expect(office.plot.buildingType).toBe("Office");
  });

  it("names the count in the comparison chip and answers it per type", () => {
    const label = (t: BuildingTypeId) => suggestionChips(plot(t)).find((c) => c.id === "more-units")?.label;
    expect(label("condo")).toBe("Which design gives more units?");
    expect(label("serviced-apartment")).toBe("Which design gives more units?");
    expect(label("mixed-use")).toBe("Which design gives more units?");
    expect(label("hotel")).toBe("Which design gives more rooms?");
    expect(label("office")).toBe("Which design gives more floor area?");

    const hotel = run("hotel");
    expect(fallbackAnswer("more-units", plot("hotel"), hotel).text).toContain(`${hotel.designs[0].rooms!.toLocaleString("en-US")} rooms`);
    const mixed = run("mixed-use");
    expect(fallbackAnswer("more-units", plot("mixed-use"), mixed).text).toMatch(/sqm of shops/);
    const office = fallbackAnswer("more-units", plot("office"), run("office")).text;
    expect(office).not.toMatch(/units/);
    expect(office).toMatch(/sqm/);
  });

  it("matches room and shop questions to the comparison chip", () => {
    expect(matchChip("which design has more hotel rooms")).toBe("more-units");
    expect(matchChip("how much retail space")).toBe("more-units");
  });

  it("reports rooms, not units, when a what-if turns the condo into a hotel", () => {
    const w = whatIf(plot("condo"), { buildingType: "hotel" });
    expect(w.ok).toBe(true);
    if (!w.ok) return;
    expect(w.changes).toEqual(["Building type: Condo to Hotel"]);
    expect(w.rows.some((r) => r.label.endsWith(": rooms"))).toBe(true);
  });

  // Eval case office-12m-floor-area: the answer showed "6 x 1,601 sqm = 2,000 sqm".
  it("shows the FAR cap, then the lower office cap with its reason", () => {
    const office = PRESETS.find((p) => p.id === "office-12m")!.input;
    const r = computeFeasibility(office);
    if (!r.ok) throw new Error(r.error.message);
    expect(r.metrics.maxFloorAreaRuleId).toBe("office-floor-area");
    const a = fallbackAnswer("floor-area", office, r).text;
    expect(a).toContain(`6 x 1,601 sqm = 9,606 sqm [far]`);
    expect(a).not.toMatch(/= 2,000 sqm/);
    expect(a).toContain("2,000 sqm");
    expect(a).toContain(r.metrics.maxFloorAreaReason!);
    expect(a).toContain("[office-floor-area]");
  });

  it("shows only the FAR line when FAR is the binding cap", () => {
    const r = run("condo");
    const a = fallbackAnswer("floor-area", plot("condo"), r).text;
    expect(r.metrics.maxFloorAreaRuleId ?? "far").toBe("far");
    expect(a).toContain(`= ${r.metrics.maxFloorAreaSqm.toLocaleString("en-US")} sqm [far]`);
    expect(a).not.toMatch(/lower cap/i);
  });
});
