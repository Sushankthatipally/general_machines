/**
 * Facades for neighbouring buildings: a look per building from its height and a hash of its id,
 * and one small texture array of facade tiles painted in code. One tile is one bay wide and one
 * floor tall, so walls with UVs in bays and floors keep windows at real size.
 */
import * as THREE from "three";

/** Typical storey height used to count floors from a building's height. */
export const FLOOR_M = 3.2;
/** Under this height a building reads as low-rise (shophouses, ground floor shops). */
export const LOW_RISE_M = 15;
/** Over this height a building gets a glass curtain wall. */
export const TALL_M = 60;

export const TILE = { residential: 0, shophouse: 1, shopfront: 2, glass: 3, office: 4 } as const;
export type Tile = (typeof TILE)[keyof typeof TILE];
/** Bay width in metres for each tile, by tile index. */
export const TILE_BAY: Record<Tile, number> = { 0: 3, 1: 4, 2: 4, 3: 1.5, 4: 3 };

export interface NeighbourLook {
  wall: number;
  roof: number;
  /** Tile for the floors above the ground floor (or all floors when there is no shop strip). */
  upper: Tile;
  /** Tile for the ground floor, when it has a shop strip. */
  ground: Tile | null;
  floors: number;
}

/** FNV-1a, scaled to 0..1. Same id, same look, every load. */
export function hashId(id: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0) / 0x100000000;
}

const CONCRETE = 0xcdbfa8;
const WHITE = 0xeeebe4;
const CREAM = 0xe6dabd;
const GREY = 0xb8bbbd;
const BRICK = 0xa8644e;
const GLASS = 0x9dbfd3;
const PLAIN = [CONCRETE, WHITE, CREAM, GREY];
const ROOFS = [0x8d8a85, 0x9a948a, 0x7f8386, 0x958a7c, 0x86807a];

export function neighbourLook(id: string, heightM: number): NeighbourLook {
  const r = hashId(id);
  const r2 = hashId(`${id}#`);
  const floors = Math.max(1, Math.round(heightM / FLOOR_M));
  const roof = ROOFS[Math.floor(r2 * ROOFS.length)];
  if (heightM > TALL_M) return { wall: GLASS, roof, upper: TILE.glass, ground: null, floors };
  if (heightM >= LOW_RISE_M) {
    const office = r < 0.35;
    return { wall: PLAIN[Math.floor(r2 * PLAIN.length)], roof, upper: office ? TILE.office : TILE.residential, ground: null, floors };
  }
  const ground = floors >= 2 ? TILE.shopfront : null;
  if (r < 0.25) return { wall: BRICK, roof, upper: TILE.shophouse, ground, floors };
  return { wall: PLAIN[Math.floor(r2 * PLAIN.length)], roof, upper: TILE.residential, ground, floors };
}

const SIZE = 64;
let atlas: THREE.DataArrayTexture | null = null;

/**
 * The tiles as one texture array, cached (never dispose it). RGB multiplies the wall colour,
 * so walls are near white; alpha marks window glass, which can glow at night.
 */
export function facadeAtlas(): THREE.DataArrayTexture {
  if (atlas) return atlas;
  const layers = Object.keys(TILE_BAY).length;
  const data = new Uint8Array(SIZE * SIZE * 4 * layers);
  const fill = (layer: number, x0: number, y0: number, x1: number, y1: number, rgb: [number, number, number], glass = 0) => {
    for (let y = y0; y < y1; y++)
      for (let x = x0; x < x1; x++) {
        const i = ((layer * SIZE + y) * SIZE + x) * 4;
        data[i] = rgb[0];
        data[i + 1] = rgb[1];
        data[i + 2] = rgb[2];
        data[i + 3] = glass;
      }
  };
  const wall: [number, number, number] = [240, 240, 240];
  const pane: [number, number, number] = [70, 82, 92];

  // Residential: slab line, one window per bay with a centre frame.
  fill(TILE.residential, 0, 0, SIZE, SIZE, wall);
  fill(TILE.residential, 0, 0, SIZE, 4, [255, 255, 255]);
  fill(TILE.residential, 14, 14, 50, 52, pane, 255);
  fill(TILE.residential, 31, 14, 33, 52, [200, 200, 200]);

  // Shophouse upper floors: a wide window with shutter slats over a ledge.
  fill(TILE.shophouse, 0, 0, SIZE, SIZE, wall);
  fill(TILE.shophouse, 0, 0, SIZE, 6, [205, 205, 205]);
  fill(TILE.shophouse, 0, 0, 3, SIZE, [215, 215, 215]);
  fill(TILE.shophouse, 9, 16, 55, 52, pane, 255);
  for (let y = 18; y < 50; y += 6) fill(TILE.shophouse, 9, y, 55, y + 2, [120, 126, 130], 255);

  // Shopfront: rolling shutter and glass, fascia on top, a pier at the bay edge. Painted in its own colours.
  fill(TILE.shopfront, 0, 0, SIZE, SIZE, [196, 198, 200]);
  for (let y = 2; y < 40; y += 4) fill(TILE.shopfront, 4, y, 30, y + 2, [150, 154, 158]);
  fill(TILE.shopfront, 32, 0, SIZE, 40, [92, 108, 118], 255);
  fill(TILE.shopfront, 0, 40, SIZE, 56, [225, 205, 160]);
  fill(TILE.shopfront, 0, 0, 4, 56, [232, 230, 226]);

  // Glass curtain wall: light glass (the wall colour tints it), thin mullions and a spandrel line.
  fill(TILE.glass, 0, 0, SIZE, SIZE, [215, 228, 236], 255);
  fill(TILE.glass, 0, 0, 3, SIZE, [110, 118, 124]);
  fill(TILE.glass, 0, 0, SIZE, 6, [140, 150, 158]);

  // Office: spandrel bands with ribbon windows.
  fill(TILE.office, 0, 0, SIZE, SIZE, wall);
  fill(TILE.office, 0, 16, SIZE, 54, pane, 255);
  fill(TILE.office, 0, 16, 2, 54, [190, 190, 190]);

  const tex = new THREE.DataArrayTexture(data, SIZE, SIZE, layers);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  atlas = tex;
  return tex;
}
