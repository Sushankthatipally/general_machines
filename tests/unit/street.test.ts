import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { makeFrame } from "@/lib/geometry/frame";
import { bearingDeg, offsetMetres } from "@/lib/ar/geo";
import {
  CAMERA_HEIGHT_M,
  MAX_FOV,
  cameraYawRad,
  choosePano,
  designPosition,
  fitAspect,
  formatPanoDate,
  headingToPlot,
  initialView,
  keyWorksOn,
  plotOffset,
  roadProbes,
  sphereYawRad,
  stepLinks,
  tileGrid,
  tileOrder,
  uniquePanoIds,
  wrapDeg,
} from "@/lib/street/pano";
import type { LngLat } from "@/lib/types";

/** A 40 x 30 m plot around a Bangkok point, built in metres so the answers are known. */
const C: LngLat = [100.5138, 13.7844];
const f = makeFrame([C]);
const at = (east: number, north: number) => f.toLngLat({ x: east, y: north });
// Counter-clockwise: south edge (0) runs west to east along y = -15.
const CCW: LngLat[] = [at(-20, -15), at(20, -15), at(20, 15), at(-20, 15)];
const CW: LngLat[] = [...CCW].reverse();

/** Heading of a three.js direction in scene axes (east +X, north -Z). */
const headingOf = (v: THREE.Vector3) => ((Math.atan2(v.x, -v.z) * 180) / Math.PI + 360) % 360;

describe("roadProbes", () => {
  it("puts the probe on the road centre line in front of the edge midpoint", () => {
    const [p] = roadProbes(CCW, [{ edgeIndex: 0, widthM: 12 }]);
    const o = offsetMetres(C, [p.lng, p.lat]);
    expect(o.east).toBeCloseTo(0, 1);
    expect(o.north).toBeCloseTo(-21, 1); // edge at -15, half the 12 m road further south
    expect(p.edgeIndex).toBe(0);
  });

  it("pushes outward for a clockwise ring too", () => {
    // In the reversed ring the south edge runs from index 2 (east end) to 3 (west end).
    const [p] = roadProbes(CW, [{ edgeIndex: 2, widthM: 10 }]);
    const o = offsetMetres(C, [p.lng, p.lat]);
    expect(o.east).toBeCloseTo(0, 1);
    expect(o.north).toBeCloseTo(-20, 1);
  });

  it("adds end probes on long frontages, after every midpoint", () => {
    const probes = roadProbes(CCW, [
      { edgeIndex: 0, widthM: 10 }, // 40 m long
      { edgeIndex: 1, widthM: 8 }, // 30 m long, not long enough
    ]);
    expect(probes.map((p) => p.edgeIndex)).toEqual([0, 1, 0, 0]);
    const east = probes.slice(2).map((p) => offsetMetres(C, [p.lng, p.lat]).east);
    expect(east[0]).toBeCloseTo(-12, 1);
    expect(east[1]).toBeCloseTo(12, 1);
  });

  it("ignores bad edges and short rings", () => {
    expect(roadProbes(CCW, [{ edgeIndex: 9, widthM: 10 }])).toEqual([]);
    expect(roadProbes(CCW.slice(0, 2), [{ edgeIndex: 0, widthM: 10 }])).toEqual([]);
  });
});

describe("pano choice", () => {
  it("keeps pano ids in probe order without blanks or repeats", () => {
    expect(uniquePanoIds(["a", "", "b", "a", "c", "d"], 3)).toEqual(["a", "b", "c"]);
  });

  it("chooses the pano nearest to a probe", () => {
    const probes = roadProbes(CCW, [{ edgeIndex: 0, widthM: 12 }]);
    const pick = (east: number, north: number, id: string) => {
      const [lng, lat] = at(east, north);
      return { id, lat, lng };
    };
    const chosen = choosePano([pick(30, -21, "far"), pick(3, -22, "near"), pick(0, 25, "behind")], probes);
    expect(chosen?.id).toBe("near");
    expect(choosePano([], probes)).toBeNull();
  });
});

describe("placing the plot", () => {
  const pano = at(5, -21);

  it("gives the plot centre offset from the pano in metres", () => {
    const o = plotOffset(pano, CCW);
    expect(o.east).toBeCloseTo(-5, 1);
    expect(o.north).toBeCloseTo(21, 1);
  });

  it("gives the heading from the pano to the plot", () => {
    expect(headingToPlot(at(0, -21), CCW)).toBeCloseTo(0, 1);
    expect(headingToPlot(at(30, 0), CCW)).toBeCloseTo(270, 1);
    expect(headingToPlot(pano, CCW)).toBeCloseTo(bearingDeg({ east: -5, north: 21 }), 3);
  });

  it("puts the design on the ground below the camera, north as -Z", () => {
    const p = designPosition({ east: -5, north: 21 });
    expect(p).toEqual({ x: -5, y: -CAMERA_HEIGHT_M, z: -21 });
  });
});

describe("panorama orientation", () => {
  // The sphere the viewer uses: seen from inside, so mirrored in x.
  const sphere = new THREE.SphereGeometry(1, 64, 32);
  sphere.scale(-1, 1, 1);
  const uv = sphere.getAttribute("uv");
  const pos = sphere.getAttribute("position");
  /** Direction of the sphere vertex nearest to a texture coordinate. */
  const dirAt = (u: number, v: number) => {
    let best = 0;
    let bestD = Infinity;
    for (let i = 0; i < uv.count; i++) {
      const d = Math.hypot(uv.getX(i) - u, uv.getY(i) - v);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    return new THREE.Vector3(pos.getX(best), pos.getY(best), pos.getZ(best));
  };

  for (const heading of [0, 94.35, 118.97, 271]) {
    it(`turns the image centre to the pano heading ${heading}`, () => {
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, sphereYawRad(heading), 0));
      const centre = dirAt(0.5, 0.5).applyQuaternion(q);
      expect(wrapDeg(headingOf(centre) - heading)).toBeCloseTo(0, 0);
      // A quarter of the image to the right is 90 degrees clockwise.
      const right = dirAt(0.75, 0.5).applyQuaternion(q);
      expect(wrapDeg(headingOf(right) - heading - 90)).toBeCloseTo(0, 0);
    });
  }

  it("has the top of the image up", () => {
    expect(dirAt(0.5, 1).y).toBeCloseTo(1, 3);
  });

  it("points the camera at a heading", () => {
    for (const h of [0, 45, 200]) {
      const cam = new THREE.PerspectiveCamera();
      cam.rotation.set(0, cameraYawRad(h), 0, "YXZ");
      cam.updateMatrixWorld();
      expect(wrapDeg(headingOf(cam.getWorldDirection(new THREE.Vector3())) - h)).toBeCloseTo(0, 5);
    }
  });
});

describe("tiles", () => {
  it("is 8 x 4 tiles at zoom 3 for a 16384 x 8192 panorama", () => {
    expect(tileGrid({ imageWidth: 16384, imageHeight: 8192, tileWidth: 512, tileHeight: 512 }, 3)).toEqual({
      width: 4096,
      height: 2048,
      cols: 8,
      rows: 4,
    });
  });

  it("rounds up the grid for older 13312 px panoramas", () => {
    expect(tileGrid({ imageWidth: 13312, imageHeight: 6656, tileWidth: 512, tileHeight: 512 }, 3)).toEqual({
      width: 3328,
      height: 1664,
      cols: 7,
      rows: 4,
    });
  });

  it("loads the horizon band where the user looks first", () => {
    const order = tileOrder({ cols: 8, rows: 4 }, 100, 100);
    expect(order).toHaveLength(32);
    expect(order[0].y === 1 || order[0].y === 2).toBe(true);
    expect([3, 4]).toContain(order[0].x);
    // Looking 180 degrees away starts at the image edges.
    const back = tileOrder({ cols: 8, rows: 4 }, 100, 280);
    expect([0, 7]).toContain(back[0].x);
  });
});

describe("initialView", () => {
  it("frames a low building with room to spare", () => {
    const v = initialView(20, 12);
    expect(v.fovDeg).toBeGreaterThanOrEqual(30);
    expect(v.fovDeg).toBeLessThanOrEqual(MAX_FOV);
    const bottom = (Math.atan2(-CAMERA_HEIGHT_M, 20) * 180) / Math.PI;
    const top = (Math.atan2(12 - CAMERA_HEIGHT_M, 20) * 180) / Math.PI;
    expect(v.pitchDeg - v.fovDeg / 2).toBeLessThan(bottom);
    expect(v.pitchDeg + v.fovDeg / 2).toBeGreaterThan(top);
  });

  it("keeps the base in sight when a tall tower does not fit", () => {
    const v = initialView(20, 120);
    expect(v.fovDeg).toBe(MAX_FOV);
    const bottom = (Math.atan2(-CAMERA_HEIGHT_M, 20) * 180) / Math.PI;
    expect(v.pitchDeg - v.fovDeg / 2).toBeLessThan(bottom);
  });
});

describe("fitAspect", () => {
  const hfov = (v: number, aspect: number) => (2 * Math.atan(Math.tan((v * Math.PI) / 360) * aspect) * 180) / Math.PI;

  it("leaves a landscape view as it is", () => {
    expect(fitAspect(60, 1.6)).toBe(60);
  });

  it("widens a portrait view to show 70 degrees side to side, up to the limit", () => {
    const v = fitAspect(50, 0.9);
    expect(hfov(v, 0.9)).toBeCloseTo(70, 3);
    expect(fitAspect(60, 0.46)).toBe(MAX_FOV);
  });
});

describe("stepLinks", () => {
  it("picks the links to the left and right of the plot", () => {
    const links = [
      { panoId: "west", heading: 299 },
      { panoId: "east", heading: 119 },
    ];
    // Plot to the north-east (about 30 degrees): 299 is to its left, 119 to its right.
    const s = stepLinks(links, 30);
    expect(s.left?.panoId).toBe("west");
    expect(s.right?.panoId).toBe("east");
    expect(stepLinks([], 30)).toEqual({ left: null, right: null });
  });
});

describe("keyWorksOn", () => {
  it("allows only the hosts the key is restricted to", () => {
    expect(keyWorksOn("plotline.sushank.dev")).toBe(true);
    expect(keyWorksOn("localhost:3005")).toBe(true);
    expect(keyWorksOn("localhost:3009")).toBe(false);
    expect(keyWorksOn("evil.example")).toBe(false);
  });
});

describe("helpers", () => {
  it("wraps degrees", () => {
    expect(wrapDeg(190)).toBe(-170);
    expect(wrapDeg(-180)).toBe(180);
    expect(wrapDeg(720)).toBe(0);
  });

  it("formats the image date", () => {
    expect(formatPanoDate("2024-11")).toBe("Nov 2024");
    expect(formatPanoDate("2019")).toBe("2019");
    expect(formatPanoDate(undefined)).toBeNull();
  });
});
