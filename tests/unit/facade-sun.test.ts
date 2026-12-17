import { describe, expect, it } from "vitest";
import { bangkokTime, clockLabel, sunPosition } from "@/lib/facade/sun";

const BKK: [number, number] = [13.7563, 100.5018]; // lat, lng

/** Highest sun of the day, sampled every 5 minutes. */
function noon(day: "mar" | "jun" | "dec") {
  let best = { altitude: -90, azimuth: 0, minutes: 0 };
  for (let m = 9 * 60; m <= 15 * 60; m += 5) {
    const s = sunPosition(bangkokTime(day, m, 2026), ...BKK);
    if (s.altitude > best.altitude) best = { ...s, minutes: m };
  }
  return best;
}

describe("sun for Bangkok", () => {
  it("turns a Bangkok clock time into the right instant (UTC+7)", () => {
    expect(bangkokTime("jun", 12 * 60, 2026).toISOString()).toBe("2026-06-21T05:00:00.000Z");
    expect(bangkokTime("dec", 6 * 60 + 30, 2026).toISOString()).toBe("2026-12-21T23:30:00.000Z");
    expect(clockLabel(870)).toBe("14:30");
  });

  it("peaks near 90 - latitude + declination, with solar noon around 12:15 to 12:25", () => {
    const mar = noon("mar");
    const jun = noon("jun");
    const dec = noon("dec");
    expect(mar.altitude).toBeCloseTo(90 - 13.76, 0); // equinox: about 76.2
    expect(jun.altitude).toBeGreaterThan(79);
    expect(jun.altitude).toBeLessThan(81.5); // 90 - (23.44 - 13.76) = 80.3
    expect(dec.altitude).toBeGreaterThan(52);
    expect(dec.altitude).toBeLessThan(53.6); // 90 - 13.76 - 23.44 = 52.8
    for (const n of [mar, jun, dec]) {
      expect(n.minutes).toBeGreaterThanOrEqual(12 * 60 + 5);
      expect(n.minutes).toBeLessThanOrEqual(12 * 60 + 35);
    }
  });

  it("stands north of Bangkok at June noon and south in December", () => {
    const jun = noon("jun").azimuth;
    const dec = noon("dec").azimuth;
    expect(Math.min(jun, 360 - jun)).toBeLessThan(25); // near 0 (north)
    expect(Math.abs(dec - 180)).toBeLessThan(25);
  });

  it("rises in the east and sets in the west, below the horizon at night", () => {
    const morning = sunPosition(bangkokTime("mar", 8 * 60, 2026), ...BKK);
    const evening = sunPosition(bangkokTime("mar", 17 * 60, 2026), ...BKK);
    const night = sunPosition(bangkokTime("mar", 23 * 60, 2026), ...BKK);
    expect(Math.abs(morning.azimuth - 90)).toBeLessThan(15);
    expect(Math.abs(evening.azimuth - 270)).toBeLessThan(15);
    expect(night.altitude).toBeLessThan(0);
  });
});
