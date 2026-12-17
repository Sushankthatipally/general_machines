import { describe, expect, it } from "vitest";
import { parseLandQuery } from "@/lib/landsearch/query";

describe("parseLandQuery", () => {
  it.each([
    // A plain size means "about": 0.8 to 1.4 times it.
    ["can you search me a 100 sqm open land plot", { minSqm: 80, maxSqm: 140, targetSqm: 100 }],
    ["search for 1000 sqm open land", { minSqm: 800, maxSqm: 1400, targetSqm: 1000 }],
    ["find 1,000 sqm", { minSqm: 800, maxSqm: 1400, targetSqm: 1000 }],
    ["2500 m2 near the station", { minSqm: 2000, maxSqm: 3500, targetSqm: 2500 }],
    ["300 square metres", { minSqm: 240, maxSqm: 420, targetSqm: 300 }],
    ["300 sq m", { minSqm: 240, maxSqm: 420, targetSqm: 300 }],
    ["1 rai of empty land", { minSqm: 1280, maxSqm: 2240, targetSqm: 1600 }],
    ["2 rai", { minSqm: 2560, maxSqm: 4480, targetSqm: 3200 }],
    ["หาที่ดินว่าง 1 ไร่", { minSqm: 1280, maxSqm: 2240, targetSqm: 1600 }],
    ["400 sq wah", { minSqm: 1280, maxSqm: 2240, targetSqm: 1600 }],
    ["100 ตารางวา", { minSqm: 320, maxSqm: 560, targetSqm: 400 }],
    ["1 rai 2 ngan", { minSqm: 1920, maxSqm: 3360, targetSqm: 2400 }],
    ["๑ ไร่", { minSqm: 1280, maxSqm: 2240, targetSqm: 1600 }],
  ])("reads %s", (text, want) => {
    expect(parseLandQuery(text)).toEqual(want);
  });

  it("reads a range with the unit once or twice", () => {
    expect(parseLandQuery("between 1 and 2 rai")).toEqual({ minSqm: 1600, maxSqm: 3200, targetSqm: 2400 });
    expect(parseLandQuery("from 500 sqm to 800 sqm")).toEqual({ minSqm: 500, maxSqm: 800, targetSqm: 650 });
    expect(parseLandQuery("200-400 sqm")).toEqual({ minSqm: 200, maxSqm: 400, targetSqm: 300 });
    expect(parseLandQuery("2 to 1 rai")).toEqual({ minSqm: 1600, maxSqm: 3200, targetSqm: 2400 });
  });

  it("keeps an exact size tight", () => {
    expect(parseLandQuery("exactly 1000 sqm")).toEqual({ minSqm: 950, maxSqm: 1050, targetSqm: 1000 });
    expect(parseLandQuery("1 rai exact")).toEqual({ minSqm: 1520, maxSqm: 1680, targetSqm: 1600 });
  });

  it("leaves the top open for at least", () => {
    expect(parseLandQuery("at least 1000 sqm")).toEqual({ minSqm: 1000, targetSqm: 1000 });
    expect(parseLandQuery("1 rai or more")).toEqual({ minSqm: 1600, targetSqm: 1600 });
    expect(parseLandQuery("ที่ดิน 2 ไร่ขึ้นไป")).toEqual({ minSqm: 3200, targetSqm: 3200 });
  });

  it("caps the top for at most", () => {
    expect(parseLandQuery("under 500 sqm")).toEqual({ minSqm: 0, maxSqm: 500, targetSqm: 500 });
    expect(parseLandQuery("up to 1 rai")).toEqual({ minSqm: 0, maxSqm: 1600, targetSqm: 1600 });
  });

  it("finds no size when there is none or no unit", () => {
    expect(parseLandQuery("find me open land")).toBeNull();
    expect(parseLandQuery("1000")).toBeNull();
    expect(parseLandQuery("a 6 m road")).toBeNull();
    expect(parseLandQuery("0 sqm")).toBeNull();
  });
});
