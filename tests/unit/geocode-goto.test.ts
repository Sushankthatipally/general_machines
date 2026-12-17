import { describe, expect, it } from "vitest";
import { gotoIntent } from "@/lib/chat/goto-request";
import { matchChip } from "@/lib/chat/fallback";
import { outsideDemoArea } from "@/lib/geocode/area";
import { useMapGoto } from "@/lib/geocode/state";

describe("going to a place from the chat", () => {
  it.each([
    ["go to Siam Square", "Siam Square"],
    ["take me to 13.78, 100.51", "13.78, 100.51"],
    ["show Ari BTS", "Ari BTS"],
    ["Where is Chatuchak Park?", "Chatuchak Park"],
    ["fly to Samsen Road please", "Samsen Road"],
    ["ไปที่ สยามสแควร์", "สยามสแควร์"],
    ["13.7875, 100.5125", "13.7875, 100.5125"],
    ["https://maps.google.com/?q=13.7462,100.5347", "https://maps.google.com/?q=13.7462,100.5347"],
  ])("goes for: %s", (text, query) => {
    expect(gotoIntent(text)).toEqual({ query });
  });

  it.each([
    "show me open plots about 1,600 sqm",
    "find me an empty plot of 2 rai",
    "where is the nearest station?",
    "show the permits",
    "Make a 1 rai plot here",
    "why can't I build higher?",
  ])("leaves other requests alone: %s", (text) => {
    expect(gotoIntent(text)).toBeNull();
  });

  it("keeps finding land and nearby questions on their own paths", () => {
    expect(matchChip("show me open plots about 1,600 sqm")).toBe("find-land");
    expect(matchChip("where is the nearest station?")).toBe("nearby");
  });
});

describe("map go-to and the demo area", () => {
  it("stores where to fly, with a fresh stamp each time", () => {
    useMapGoto.getState().go({ lng: 100.51, lat: 13.78, zoom: 17 });
    const a = useMapGoto.getState().target!;
    expect(a).toMatchObject({ lng: 100.51, lat: 13.78, zoom: 17 });
    useMapGoto.getState().go({ lng: 100.51, lat: 13.78, zoom: 17 });
    expect(useMapGoto.getState().target!.at).toBeGreaterThanOrEqual(a.at);
    expect(useMapGoto.getState().target).not.toBe(a);
  });

  it("knows when a place is outside the area with detailed data", () => {
    expect(outsideDemoArea({ lng: 100.5125, lat: 13.7875 })).toBe(false);
    expect(outsideDemoArea({ lng: 100.5343, lat: 13.7455 })).toBe(true);
    expect(outsideDemoArea({ lng: 98.98, lat: 18.79 })).toBe(true);
  });
});
