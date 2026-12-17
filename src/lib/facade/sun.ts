/** Sun position for Bangkok shading and shadows. Inline maths, no dependency. */

export interface Sun {
  /** Degrees clockwise from north. */
  azimuth: number;
  /** Degrees above the horizon. */
  altitude: number;
}

/** Approximate sun position (NOAA-style formulas); good to about a degree, plenty for shading. */
export function sunPosition(date: Date, lat: number, lng: number): Sun {
  const rad = Math.PI / 180;
  const d = date.getTime() / 86400000 - 10957.5; // days since J2000.0
  const g = (357.529 + 0.98560028 * d) * rad;
  const q = 280.459 + 0.98564736 * d;
  const lambda = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * rad;
  const eps = (23.439 - 0.00000036 * d) * rad;
  const ra = Math.atan2(Math.cos(eps) * Math.sin(lambda), Math.cos(lambda));
  const dec = Math.asin(Math.sin(eps) * Math.sin(lambda));
  const gmst = (18.697374558 + 24.06570982441908 * d) % 24;
  const ha = (gmst * 15 + lng) * rad - ra;
  const phi = lat * rad;
  const alt = Math.asin(Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(ha));
  const az = Math.atan2(-Math.sin(ha), Math.tan(dec) * Math.cos(phi) - Math.sin(phi) * Math.cos(ha));
  return { azimuth: ((az / rad) % 360 + 360) % 360, altitude: alt / rad };
}

/** The three days the time control offers: equinox and the two solstices. */
export const SUN_DAYS = [
  { id: "mar", label: "21 Mar", month: 2, day: 21 },
  { id: "jun", label: "21 Jun", month: 5, day: 21 },
  { id: "dec", label: "22 Dec", month: 11, day: 22 },
] as const;
export type SunDay = (typeof SUN_DAYS)[number]["id"];

/** Bangkok is UTC+7 all year. */
const BANGKOK_OFFSET_MIN = 7 * 60;

/** The instant for a day and a Bangkok clock time in minutes after midnight. */
export function bangkokTime(day: SunDay, minutes: number, year = new Date().getFullYear()): Date {
  const d = SUN_DAYS.find((x) => x.id === day) ?? SUN_DAYS[0];
  return new Date(Date.UTC(year, d.month, d.day, 0, minutes - BANGKOK_OFFSET_MIN));
}

/** "14:30" for 870 minutes. */
export function clockLabel(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/** Below this altitude the sun casts no useful shadows (they run off to the horizon). */
export const MIN_SHADOW_ALTITUDE = 3;
