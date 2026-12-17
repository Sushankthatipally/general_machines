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
  it("rejects coordinates outside the world (crafted links must never crash the app)", () => {
    const bad = encodeInput({ ...input, ring: [[1e9, 1e9], [2e9, 2e9], [3e9, 1e9]] });
    expect(decodeInput(bad)).toBeNull();
    const badLat = encodeInput({ ...input, ring: [[100.5, 91], [100.51, 13.7], [100.51, 13.71]] });
    expect(decodeInput(badLat)).toBeNull();
  });
  it("drops road edges that are not on the plot", () => {
    const code = encodeInput({ ...input, roads: [{ edgeIndex: 99, widthM: 8, widthSource: "manual" }, { edgeIndex: -1, widthM: 8, widthSource: "manual" }, input.roads[0]] });
    expect(decodeInput(code)?.roads).toEqual(input.roads);
  });
  it("drops road edges with a width that is not a sane number", () => {
    const code = encodeInput({ ...input, roads: [{ edgeIndex: 1, widthM: -5, widthSource: "manual" }, { edgeIndex: 2, widthM: 1e9, widthSource: "manual" }] });
    expect(decodeInput(code)?.roads).toEqual([]);
  });
  it("rejects a ring with fewer than 3 corners", () => {
    const bad = encodeInput({ ...input, ring: input.ring.slice(0, 2) });
    expect(decodeInput(bad)).toBeNull();
  });
});

describe("building types in links", () => {
  it.each(["hotel", "mixed-use", "serviced-apartment", "office"] as const)("keeps %s", (t) => {
    expect(decodeInput(encodeInput({ ...input, buildingType: t }))?.buildingType).toBe(t);
  });
});
