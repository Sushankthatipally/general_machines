import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { glbForShareCode, parseArQuery } from "@/lib/ar/serve";
import { encodeInput } from "@/lib/share";
import { computeFeasibility } from "@/lib/engine";
import { input, road, SQ40 } from "./helpers";

const plot = input(SQ40, [road(0, 30)]);
const code = encodeInput(plot);

function floorTops(root: THREE.Object3D): number[] {
  root.updateMatrixWorld(true);
  const out: { i: number; top: number }[] = [];
  root.traverse((o) => {
    if ((o as THREE.Mesh).isMesh && o.name.startsWith("floor-")) {
      out.push({ i: Number(o.name.slice(6)), top: new THREE.Box3().setFromObject(o).max.y });
    }
  });
  return out.sort((a, b) => a.i - b.i).map((f) => f.top);
}

describe("AR model from a share code (server)", () => {
  it("reads the query and rejects bad values", () => {
    const q = (s: string) => parseArQuery(new URLSearchParams(s));
    expect(q(`p=${code}&design=slab&scale=real&env=1`)).toEqual({ code, designId: "slab", scale: "real", envelope: true });
    expect(q(`p=${code}&design=slab`)).toEqual({ code, designId: "slab", scale: "tabletop", envelope: false });
    expect(q(`design=slab`)).toBeNull();
    expect(q(`p=${code}&design=castle`)).toBeNull();
    expect(q(`p=${code}&design=slab&scale=huge`)).toBeNull();
  });

  it("builds the same floors as the engine, at real size, without a browser", async () => {
    const res = computeFeasibility(plot);
    if (!res.ok) throw new Error("engine failed");
    const design = res.designs[0];
    const out = await glbForShareCode({ code, designId: design.id, scale: "real", envelope: true });
    if (!out.ok) throw new Error(out.message);
    const gltf = await new GLTFLoader().parseAsync(out.glb, "");
    const tops = floorTops(gltf.scene);
    expect(tops).toHaveLength(design.floors.length);
    tops.forEach((t, i) => expect(t).toBeCloseTo(design.floors[i].topM, 2));
  });

  it("returns a clear error for a bad code or a design the plot does not have", async () => {
    const bad = await glbForShareCode({ code: "not-a-code", designId: "slab", scale: "real", envelope: false });
    expect(bad).toMatchObject({ ok: false, status: 400 });
    const tiny = encodeInput(input([[0, 0], [1, 0], [0, 0.0001]], []));
    const broken = await glbForShareCode({ code: tiny, designId: "slab", scale: "real", envelope: false });
    expect(broken.ok).toBe(false);
  });
});
