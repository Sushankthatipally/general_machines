/**
 * Coordinates typed or pasted by the user: decimal degrees in either order, degrees-minutes-seconds,
 * and Google Maps links. Thai digits are read too. Pure.
 */

export interface Point {
  lat: number;
  lng: number;
}

const THAI_DIGITS = "๐๑๒๓๔๕๖๗๘๙";
const toAscii = (s: string) => s.replace(/[๐-๙]/g, (d) => String(THAI_DIGITS.indexOf(d)));

const valid = (lat: number, lng: number) => Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && !(lat === 0 && lng === 0);
const point = (lat: number, lng: number): Point | null => (valid(lat, lng) ? { lat, lng } : null);

function fromGoogleLink(s: string): Point | null {
  if (!/google\.[a-z.]+\/maps|maps\.google\.|goo\.gl\/maps|maps\.app\.goo\.gl/i.test(s)) return null;
  // The place pin first: the @ part is only where the camera was.
  const pin = s.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/);
  if (pin) return point(Number(pin[1]), Number(pin[2]));
  const q = s.match(/[?&](?:q|query|ll|center|destination)=(-?\d+\.\d+)(?:,|%2C)\s*(-?\d+\.\d+)/i);
  if (q) return point(Number(q[1]), Number(q[2]));
  const cam = s.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/);
  if (cam) return point(Number(cam[1]), Number(cam[2]));
  return null;
}

function fromDms(s: string): Point | null {
  const re = /(\d{1,3})\s*°\s*(\d{1,2})\s*['′]\s*(\d{1,2}(?:\.\d+)?)\s*(?:["″]|'')?\s*([NSEW])/gi;
  const parts = [...s.matchAll(re)].map((m) => {
    const v = Number(m[1]) + Number(m[2]) / 60 + Number(m[3]) / 3600;
    const h = m[4].toUpperCase();
    return { v: h === "S" || h === "W" ? -v : v, axis: h === "N" || h === "S" ? "lat" : "lng" };
  });
  const lat = parts.find((p) => p.axis === "lat");
  const lng = parts.find((p) => p.axis === "lng");
  return lat && lng ? point(lat.v, lng.v) : null;
}

/** Two decimal numbers. Latitude is the one within 90; if both are, the first is latitude, as Google writes them. */
function fromDecimal(s: string): Point | null {
  const m = s.match(/(-?\d{1,3}\.\d+)\s*°?\s*([NS])?\s*[,;\s]\s*(-?\d{1,3}\.\d+)\s*°?\s*([EW])?/i);
  if (!m) return null;
  let a = Number(m[1]);
  let b = Number(m[3]);
  if (m[2]?.toUpperCase() === "S") a = -a;
  if (m[4]?.toUpperCase() === "W") b = -b;
  if (Math.abs(a) > 90 && Math.abs(b) <= 90) return point(b, a);
  return point(a, b);
}

export function parseLocation(text: string): Point | null {
  const s = toAscii(text.trim());
  if (!s) return null;
  return fromGoogleLink(s) ?? fromDms(s) ?? fromDecimal(s);
}
