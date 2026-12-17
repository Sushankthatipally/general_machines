/**
 * Small facade textures for the low-detail building, painted in code (no image files, no DOM).
 * One tile is one bay wide and one floor tall. Textures are cached and shared; never dispose them.
 */
import * as THREE from "three";
import type { BuildingTypeId } from "../types";
import { styleFor } from "./styles";

export type TextureRole = "typical" | "lobby" | "retail";

/** Metres of facade per texture tile, across. */
export const TEXTURE_BAY: Record<BuildingTypeId | "lobby" | "retail", number> = {
  condo: 3,
  "serviced-apartment": 3,
  "mixed-use": 3,
  hotel: 4,
  office: 1.5,
  lobby: 3,
  retail: 6,
};

const SIZE = 64;
const cache = new Map<string, THREE.DataTexture>();

type Paint = (x0: number, y0: number, x1: number, y1: number, color: number) => void;

function painter(data: Uint8Array): Paint {
  return (x0, y0, x1, y1, color) => {
    const r = (color >> 16) & 255;
    const g = (color >> 8) & 255;
    const b = color & 255;
    for (let y = y0; y < y1; y++)
      for (let x = x0; x < x1; x++) {
        const i = (y * SIZE + x) * 4;
        data[i] = r;
        data[i + 1] = g;
        data[i + 2] = b;
        data[i + 3] = 255;
      }
  };
}

/**
 * The colour tile for a role, or with `glow` the matching emissive tile (black except lit
 * windows and shopfronts). Row 0 is the bottom of the floor.
 */
export function facadeTexture(type: BuildingTypeId, role: TextureRole, dark: boolean, glow = false): THREE.DataTexture {
  const key = `${type}:${role}:${dark ? 1 : 0}:${glow ? 1 : 0}`;
  const hit = cache.get(key);
  if (hit) return hit;

  const { colors } = styleFor(type);
  const data = new Uint8Array(SIZE * SIZE * 4);
  const fill = painter(data);
  const lit = 0xffc98a;
  const glass = glow ? lit : colors.glass;
  const solid = (c: number) => (glow ? 0x000000 : c);

  if (role === "retail") {
    fill(0, 0, SIZE, SIZE, glow ? lit : colors.shopfront);
    fill(0, 44, SIZE, SIZE, solid(colors.canopy));
    fill(0, 0, 4, 44, solid(colors.wall));
    fill(31, 0, 33, 44, solid(colors.frame));
  } else if (role === "lobby") {
    fill(0, 0, SIZE, SIZE, glow ? lit : colors.glass);
    fill(0, 54, SIZE, SIZE, solid(colors.slab));
    fill(0, 0, 2, 54, solid(colors.frame));
  } else if (type === "office") {
    fill(0, 0, SIZE, SIZE, dark || !glow ? glass : 0x000000);
    fill(0, 0, SIZE, 15, solid(colors.wall));
    fill(0, 0, 3, SIZE, solid(colors.frame));
  } else if (type === "hotel") {
    fill(0, 0, SIZE, SIZE, solid(colors.wall));
    fill(0, 0, 5, SIZE, solid(colors.frame));
    fill(20, 19, 50, 54, dark || !glow ? glass : 0x000000);
  } else {
    fill(0, 0, SIZE, SIZE, solid(colors.wall));
    fill(0, 0, SIZE, 4, solid(colors.slab));
    fill(16, 4, 60, 58, dark || !glow ? glass : 0x000000);
    fill(44, 4, 46, 58, solid(colors.frame));
  }

  const tex = new THREE.DataTexture(data, SIZE, SIZE, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  cache.set(key, tex);
  return tex;
}
