import { describe, expect, it } from "vitest";
import * as THREE from "three";
import {
  bearingDeg,
  cameraFovDeg,
  compassAlpha,
  compassPoint,
  deviceQuaternion,
  distanceM,
  formatDistance,
  modelPosition,
  offsetMetres,
  siteHint,
} from "@/lib/ar/geo";
import { makeFrame } from "@/lib/geometry/frame";
import type { LngLat } from "@/lib/types";

const USER: LngLat = [100.56, 13.73];
const frame = makeFrame([USER]);
const at = (east: number, north: number) => frame.toLngLat({ x: east, y: north });

describe("offsetMetres", () => {
  it("gives metres east and north from the user to the plot", () => {
    const o = offsetMetres(USER, at(120, -45));
    expect(o.east).toBeCloseTo(120, 3);
    expect(o.north).toBeCloseTo(-45, 3);
  });

  it("matches a known distance: 0.001 degrees of latitude is about 110.6 m near Bangkok", () => {
    const o = offsetMetres([100.56, 13.73], [100.56, 13.731]);
    expect(o.east).toBeCloseTo(0, 6);
    expect(o.north).toBeGreaterThan(110.4);
    expect(o.north).toBeLessThan(110.8);
  });
});

describe("distance and bearing", () => {
  it("measures straight-line distance", () => {
    expect(distanceM({ east: 30, north: 40 })).toBeCloseTo(50, 9);
  });

  it("measures bearing clockwise from north", () => {
    expect(bearingDeg({ east: 0, north: 10 })).toBeCloseTo(0, 9);
    expect(bearingDeg({ east: 10, north: 0 })).toBeCloseTo(90, 9);
    expect(bearingDeg({ east: 0, north: -10 })).toBeCloseTo(180, 9);
    expect(bearingDeg({ east: -10, north: 0 })).toBeCloseTo(270, 9);
    expect(bearingDeg({ east: 10, north: 10 })).toBeCloseTo(45, 9);
  });

  it("names the nearest of eight compass points", () => {
    expect(compassPoint(0)).toBe("north");
    expect(compassPoint(44)).toBe("north-east");
    expect(compassPoint(100)).toBe("east");
    expect(compassPoint(200)).toBe("south");
    expect(compassPoint(350)).toBe("north");
    expect(compassPoint(315)).toBe("north-west");
  });
});

describe("siteHint", () => {
  it("says nothing when the user is near the plot", () => {
    expect(siteHint({ east: 100, north: 100 })).toBeNull();
  });

  it("says how far and which way to walk", () => {
    expect(siteHint({ east: 300, north: 300 })).toBe("Walk 420 m north-east");
    expect(formatDistance(1850)).toBe("1.9 km");
  });

  it("does not suggest walking when the plot is in another city", () => {
    expect(siteHint({ east: 0, north: -40_000 })).toBe("The plot is 40 km south. Go to the site to see the building there.");
  });
});

describe("compassAlpha", () => {
  it("uses the iOS compass heading, turned into an anticlockwise alpha", () => {
    expect(compassAlpha({ alpha: 12, beta: 90, gamma: 0, absolute: false, webkitCompassHeading: 90 })).toBe(270);
    expect(compassAlpha({ alpha: 12, beta: 90, gamma: 0, absolute: false, webkitCompassHeading: 0 })).toBe(0);
  });

  it("uses alpha as is when it is absolute (Android)", () => {
    expect(compassAlpha({ alpha: 30, beta: 90, gamma: 0, absolute: true })).toBe(30);
  });

  it("returns null when the reading has no north reference", () => {
    expect(compassAlpha({ alpha: 30, beta: 90, gamma: 0, absolute: false })).toBeNull();
    expect(compassAlpha({ alpha: null, beta: null, gamma: null, absolute: true })).toBeNull();
  });
});

describe("deviceQuaternion", () => {
  const forward = (alpha: number, beta: number, gamma: number, screen = 0) =>
    new THREE.Vector3(0, 0, -1).applyQuaternion(deviceQuaternion(alpha, beta, gamma, screen, new THREE.Quaternion()));

  it("looks north when the upright phone faces north", () => {
    const f = forward(0, 90, 0);
    expect(f.x).toBeCloseTo(0, 6);
    expect(f.y).toBeCloseTo(0, 6);
    expect(f.z).toBeCloseTo(-1, 6);
  });

  it("looks east when the upright phone faces east (heading 90, alpha 270)", () => {
    const f = forward(270, 90, 0);
    expect(f.x).toBeCloseTo(1, 6);
    expect(f.z).toBeCloseTo(0, 6);
  });

  it("looks down when the phone lies flat", () => {
    const f = forward(0, 0, 0);
    expect(f.y).toBeCloseTo(-1, 6);
  });

  it("keeps facing the same way when the phone turns to landscape", () => {
    // Landscape left (screen angle 90), upright, back camera facing north: alpha 90, beta 0, gamma -90.
    const f = forward(90, 0, -90, 90);
    expect(f.x).toBeCloseTo(0, 6);
    expect(f.z).toBeCloseTo(-1, 6);
  });
});

describe("modelPosition", () => {
  it("puts the plot east on +x and north on -z, on the ground", () => {
    const p = modelPosition({ east: 20, north: 50 }, { east: 0, north: 0 });
    expect(p).toEqual({ x: 20, y: 0, z: -50 });
  });

  it("adds the manual offset", () => {
    const p = modelPosition({ east: 20, north: 50 }, { east: -5, north: 3 });
    expect(p).toEqual({ x: 15, y: 0, z: -53 });
  });
});

describe("cameraFovDeg", () => {
  it("keeps the camera's long-side field of view on a tall phone screen", () => {
    // Portrait 3:4 video on a 9:19.5 screen: the video is scaled to the height, so the vertical view is the long side.
    expect(cameraFovDeg(390, 845, 720, 960, 67)).toBeCloseTo(67, 6);
  });

  it("narrows the vertical view when the screen is wider than the video", () => {
    // Landscape screen and landscape video of the same shape: vertical is the short side.
    const v = cameraFovDeg(960, 720, 960, 720, 67);
    const expected = (2 * Math.atan(Math.tan((67 * Math.PI) / 360) * (720 / 960)) * 180) / Math.PI;
    expect(v).toBeCloseTo(expected, 6);
  });
});
