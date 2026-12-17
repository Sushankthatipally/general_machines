import { describe, expect, it } from "vitest";
import { decodeInput, encodeInput } from "@/lib/share";
import type { PlotInput } from "@/lib/types";

const input: PlotInput = {
  ring: [[100.5125, 13.7875], [100.5129, 13.7875], [100.5129, 13.7879], [100.5125, 13.7879]],
  roads: [{ edgeIndex: 0, widthM: 12.5, widthSource: "osm-lanes", roadName: "ถนนนครไชยศรี" }],
  buildingType: "condo",
  disabledRules: ["side-setback"],
  assumptions: { avgUnitSqm: 40 },
};

describe("share codes", () => {
  it("round trips a plot, including Thai road names", () => {
    expect(decodeInput(encodeInput(input))).toEqual(input);
  });
  it("is URL safe", () => {
    expect(encodeInput(input)).toMatch(/^[A-Za-z0-9_-]+$/);
  });
  it("returns null for junk instead of throwing", () => {
    expect(decodeInput("not-a-code")).toBeNull();
    expect(decodeInput("")).toBeNull();
  });
  it("rejects a ring with fewer than 3 corners", () => {
    const bad = encodeInput({ ...input, ring: input.ring.slice(0, 2) });
    expect(decodeInput(bad)).toBeNull();
  });
});
