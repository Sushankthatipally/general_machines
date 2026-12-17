import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { glbForShareCode, parseArQuery } from "@/lib/ar/serve";
import { encodeInput } from "@/lib/share";
import { computeFeasibility } from "@/lib/engine";
import { input, road, SQ40 } from "./helpers";

const plot = input(SQ40, [road(0, 30)]);
const code = encodeInput(plot);

/** The glass meshes' box: the facade without roof equipment. */
function glassBox(root: THREE.Object3D): THREE.Box3 {
  root.updateMatrixWorld(true);
  const box = new THREE.Box3();
  root.traverse((o) => {
    if ((o as THREE.Mesh).isMesh && o.name === "facade-glass") box.union(new THREE.Box3().setFromObject(o));
  });
  return box;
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

  it("builds the engine's building at real size with its type's facade, without a browser", async () => {
    const res = computeFeasibility(plot);
    if (!res.ok) throw new Error("engine failed");
    const design = res.designs[0];
    const out = await glbForShareCode({ code, designId: design.id, scale: "real", envelope: true });
    if (!out.ok) throw new Error(out.message);
    const gltf = await new GLTFLoader().parseAsync(out.glb, "");
    const box = glassBox(gltf.scene);
    expect(box.isEmpty()).toBe(false);
    // Glass runs from the lobby up to just under the top floor's head band.
    expect(box.min.y).toBeGreaterThanOrEqual(0);
    expect(box.max.y).toBeLessThanOrEqual(design.floors[design.floors.length - 1].topM + 1e-3);
    expect(box.max.y).toBeGreaterThan(design.floors[design.floors.length - 1].baseM);
    // Instanced mullions are baked into a plain mesh, which every AR viewer can read.
    expect(gltf.scene.getObjectByName("facade-mullions")).toBeDefined();
    expect(JSON.stringify(gltf.parser.json.extensionsUsed ?? [])).not.toContain("instancing");
  });

  it("returns a clear error for a bad code or a design the plot does not have", async () => {
    const bad = await glbForShareCode({ code: "not-a-code", designId: "slab", scale: "real", envelope: false });
    expect(bad).toMatchObject({ ok: false, status: 400 });
    const tiny = encodeInput(input([[0, 0], [1, 0], [0, 0.0001]], []));
    const broken = await glbForShareCode({ code: tiny, designId: "slab", scale: "real", envelope: false });
    expect(broken.ok).toBe(false);
  });
});
