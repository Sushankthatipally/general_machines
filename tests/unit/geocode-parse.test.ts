import { describe, expect, it } from "vitest";
import { parseLocation } from "@/lib/geocode/parse";

const at = (lat: number, lng: number) => ({ lat, lng });

describe("parseLocation", () => {
  it.each([
    ["13.7875, 100.5125", at(13.7875, 100.5125)],
    ["13.7875 100.5125", at(13.7875, 100.5125)],
    ["100.5125, 13.7875", at(13.7875, 100.5125)],
    ["100.5125 13.7875", at(13.7875, 100.5125)],
    ["take me to 13.78, 100.51", at(13.78, 100.51)],
    ["13.7875N 100.5125E", at(13.7875, 100.5125)],
    ["๑๓.๗๘, ๑๐๐.๕๑", at(13.78, 100.51)],
  ])("reads decimal degrees: %s", (text, want) => {
    expect(parseLocation(text)).toEqual(want);
  });

  it("reads degrees, minutes and seconds", () => {
    const p = parseLocation(`13°47'15"N 100°30'45"E`)!;
    expect(p.lat).toBeCloseTo(13 + 47 / 60 + 15 / 3600, 6);
    expect(p.lng).toBeCloseTo(100 + 30 / 60 + 45 / 3600, 6);
    expect(parseLocation(`13°47′15″S 100°30′45″W`)!.lat).toBeLessThan(0);
  });

  it.each([
    ["https://www.google.com/maps/@13.7563,100.5018,15z", at(13.7563, 100.5018)],
    ["https://maps.google.com/?q=13.7462,100.5347", at(13.7462, 100.5347)],
    ["https://www.google.com/maps/search/?api=1&query=13.7462,100.5347", at(13.7462, 100.5347)],
    // The place pin (!3d!4d) wins over the camera (@).
    [
      "https://www.google.com/maps/place/Siam+Paragon/@13.7468,100.5326,17z/data=!3m1!4b1!4m6!3m5!1s0x0:0x0!8m2!3d13.7462!4d100.5347",
      at(13.7462, 100.5347),
    ],
  ])("reads a Google Maps link: %s", (text, want) => {
    expect(parseLocation(text)).toEqual(want);
  });

  it.each(["Siam Square", "make a 40 x 30 m plot", "1 rai plot", "13, 100", "95.5, 200.1", ""])("finds nothing in: %s", (text) => {
    expect(parseLocation(text)).toBeNull();
  });
});
