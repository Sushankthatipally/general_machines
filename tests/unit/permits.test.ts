import { describe, expect, it } from "vitest";
import { computeFeasibility } from "@/lib/engine";
import { PERMITS_NOTE, permitsFor, type PermitStep } from "@/lib/permits";
import type { PlotInput } from "@/lib/types";
import { SQ40, input, road } from "./helpers";

function steps(inp: PlotInput, designId?: Parameters<typeof permitsFor>[2]): PermitStep[] {
  return permitsFor(computeFeasibility(inp), inp, designId);
}
const byId = (s: PermitStep[], id: string) => s.find((x) => x.id === id);

const condo30 = input(SQ40, [road(0, 30)]);

describe("permitsFor", () => {
  it("condo tower on 1 rai: building permit first, EIA, high-rise extras, condo sales steps", () => {
    // default design is the tower: 9,600 sqm, 51.2 m, 189 units
    const s = steps(condo30);
    const permit = byId(s, "building-permit")!;
    expect(permit.applies).toBe("yes");
    expect(permit.duration).toMatch(/45 days/);
    expect(permit.duration).toMatch(/67 days/);
    expect(permit.confidence).toBe("verified");
    expect(permit.documents.join(" ")).toMatch(/title deed/);

    const eia = byId(s, "eia")!;
    expect(eia.applies).toBe("yes");
    expect(eia.stage).toBe("before-permit");
    expect(eia.reason).toMatch(/189 units is 80 or more/);

    expect(byId(s, "high-rise")!.applies).toBe("yes");
    expect(byId(s, "high-rise")!.reason).toMatch(/51\.2 m is 23 m or more/);
    expect(byId(s, "very-large")!.applies).toBe("no");
    expect(byId(s, "very-large")!.reason).toMatch(/9,600 sqm is under 10,000 sqm/);
    expect(byId(s, "inspections")!.applies).toBe("yes");
    expect(byId(s, "aviation")!.applies).toBe("check");
    for (const id of ["condo-registration", "sale-contract", "foreign-quota", "completion", "electricity", "water", "wastewater", "house-number", "seismic"]) {
      expect(byId(s, id), id).toBeDefined();
    }
    expect(byId(s, "condo-registration")!.stage).toBe("sales");
  });

  it("steps come in stage order, numbered from 1", () => {
    const s = steps(condo30);
    const stages = ["before-design", "before-permit", "permit", "construction", "completion", "sales"];
    expect(s.map((x) => x.order)).toEqual(s.map((_, i) => i + 1));
    const idx = s.map((x) => stages.indexOf(x.stage));
    expect(idx).toEqual([...idx].sort((a, b) => a - b));
  });

  it("uses the chosen design: the slab is under 23 m but still needs an EIA by floor area", () => {
    const s = steps(condo30, "slab");
    expect(byId(s, "high-rise")!.applies).toBe("no");
    expect(byId(s, "high-rise")!.reason).toMatch(/22\.4 m is under 23 m/);
    expect(byId(s, "eia")!.applies).toBe("yes");
    expect(byId(s, "eia")!.reason).toMatch(/4,410 sqm is 4,000 sqm or more/);
  });

  it("the EIA reason names both triggers when both are tripped", () => {
    const reason = byId(steps(condo30, "slab"), "eia")!.reason;
    expect(reason).toMatch(/87 units is 80 or more/);
    expect(reason).toMatch(/4,410 sqm is 4,000 sqm or more/);
  });

  it("hotel: EIA by rooms, a hotel licence, no condo sales steps", () => {
    const s = steps(input(SQ40, [road(0, 16)], { buildingType: "hotel" }));
    expect(byId(s, "eia")!.applies).toBe("yes");
    expect(byId(s, "eia")!.reason).toBe("195 rooms is 80 or more.");
    expect(byId(s, "hotel-licence")!.applies).toBe("yes");
    for (const id of ["condo-registration", "sale-contract", "foreign-quota"]) expect(byId(s, id)).toBeUndefined();
  });

  it("mixed-use keeps the condo sales steps; a serviced apartment asks about the hotel licence instead", () => {
    const mixed = steps(input(SQ40, [road(0, 30)], { buildingType: "mixed-use" }));
    expect(byId(mixed, "condo-registration")).toBeDefined();
    expect(byId(mixed, "eia")!.reason).toMatch(/units is 80 or more/);
    const serviced = steps(input(SQ40, [road(0, 30)], { buildingType: "serviced-apartment" }));
    expect(byId(serviced, "condo-registration")).toBeUndefined();
    expect(byId(serviced, "hotel-licence")!.applies).toBe("check");
    expect(byId(serviced, "eia")!.applies).toBe("yes");
  });

  it("office drops the condo steps and only flags the EIA as a check", () => {
    const s = steps(input(SQ40, [road(0, 30)], { buildingType: "office" }));
    for (const id of ["condo-registration", "sale-contract", "foreign-quota"]) expect(byId(s, id)).toBeUndefined();
    expect(byId(s, "eia")!.applies).toBe("check");
    expect(byId(s, "eia")!.confidence).toBe("unverified");
  });

  it("a plot with no buildable floor gives the always-needed steps and no EIA", () => {
    const tiny = input(
      [
        [0, 0],
        [6, 0],
        [6, 6],
        [0, 6],
      ],
      [road(0, 8)],
    );
    const s = steps(tiny);
    expect(byId(s, "building-permit")!.applies).toBe("yes");
    expect(byId(s, "eia")!.applies).toBe("no");
  });

  it("every step has a reason, a confidence, at least one link, and no em or en dashes", () => {
    for (const inp of [condo30, input(SQ40, [road(0, 30)], { buildingType: "office" })]) {
      for (const st of steps(inp)) {
        expect(st.reason.length, st.id).toBeGreaterThan(0);
        expect(["verified", "secondary", "unverified"]).toContain(st.confidence);
        expect(st.links.length, st.id).toBeGreaterThan(0);
        for (const l of st.links) expect(l.url).toMatch(/^https:\/\//);
        const text = [st.title, st.agency, st.reason, st.duration ?? "", st.note ?? "", ...st.documents].join(" ");
        expect(text, st.id).not.toMatch(/[\u2013\u2014]/);
      }
    }
    expect(PERMITS_NOTE).toMatch(/district office/);
  });

  it("an invalid plot gives no steps", () => {
    const bad = input(
      [
        [0, 0],
        [10, 10],
        [10, 0],
        [0, 10],
      ],
      [],
    );
    expect(steps(bad)).toEqual([]);
  });
});
