/**
 * How each building type looks: colours and the rhythm of each face.
 *
 * A face sits between the floor's outer line and a recessed glass line. Bands, piers and
 * fins fill that strip, so nothing ever reaches outside the floor outline.
 */
import type { BuildingTypeId } from "../types";

export type MaterialKey =
  | "wall"
  | "slab"
  | "frame"
  | "glass"
  | "shopfront"
  | "canopy"
  | "balustrade"
  | "roof"
  | "plant"
  | "tank"
  | "pool"
  | "deck";

/** A vertical element repeated in every bay. Positions and widths are metres within the style's bay. */
export interface Pier {
  at: number;
  width: number;
  /** Where its front face sits across the recess: 0 on the outer line, 1 on the glass line. */
  front: number;
  mat: MaterialKey;
}

export interface FaceStyle {
  /** Metres from the outer line back to the glass. */
  recess: number;
  /** Solid band at the bottom of the floor (slab edge and spandrel), flush with the outer line. */
  sill: number;
  sillMat: MaterialKey;
  /** Solid band at the top of the floor. */
  head: number;
  headMat: MaterialKey;
  glassMat: "glass" | "shopfront";
  /** Bay length in metres; each face is split into whole bays. */
  bay: number;
  piers: Pier[];
  /** Mullion positions in metres within a bay. */
  mullions: number[];
  /** Height of a glass balustrade on the outer line, for balconies. */
  balustrade?: number;
}

export type RoofKind = "tank" | "pool" | "crown";

export interface TypeStyle {
  colors: Record<MaterialKey, number>;
  /** Ordinary floors. */
  typical: FaceStyle;
  /** The two longest faces of ordinary floors (balconies), when the type has them. */
  long?: FaceStyle;
  /** Ground floor lobby. */
  lobby: FaceStyle;
  /** The lobby face toward the road: a deeper recess so the head band reads as a canopy. */
  entrance: FaceStyle;
  /** Shop floors in a mixed-use podium. */
  retail: FaceStyle;
  roof: RoofKind;
  /** Height of the roof parapet, or of the crown band for offices. */
  parapet: number;
}

const BASE_COLORS: Record<MaterialKey, number> = {
  wall: 0xb9b2a6,
  slab: 0xf1efea,
  frame: 0xd9d6cf,
  glass: 0x5b7383,
  shopfront: 0xf6dfb8,
  canopy: 0x3b3531,
  balustrade: 0xcfe4ee,
  roof: 0xa7a5a0,
  plant: 0x8c8f93,
  tank: 0xdedbd4,
  pool: 0x3ea7d3,
  deck: 0xa77c55,
};

const lobby = (glassMat: "glass" | "shopfront" = "glass", recess = 0.4): FaceStyle => ({
  recess,
  sill: 0,
  sillMat: "slab",
  head: 0.5,
  headMat: "slab",
  glassMat,
  bay: 3,
  piers: [],
  mullions: [0],
});

const retail: FaceStyle = {
  recess: 0.35,
  sill: 0,
  sillMat: "canopy",
  head: 0.9,
  headMat: "canopy",
  glassMat: "shopfront",
  bay: 6,
  piers: [{ at: 0, width: 0.5, front: 0, mat: "wall" }],
  mullions: [3],
};

const condoTypical: FaceStyle = {
  recess: 0.25,
  sill: 0.9,
  sillMat: "wall",
  head: 0.3,
  headMat: "slab",
  glassMat: "glass",
  bay: 3,
  piers: [{ at: 0, width: 1.1, front: 0.4, mat: "wall" }],
  mullions: [2.05],
};

/** Recessed balconies: the slab runs 1.2 m deep to floor-to-ceiling glass. */
const condoLong: FaceStyle = {
  recess: 1.2,
  sill: 0.15,
  sillMat: "slab",
  head: 0,
  headMat: "slab",
  glassMat: "glass",
  bay: 4.5,
  piers: [{ at: 0, width: 0.5, front: 0, mat: "wall" }],
  mullions: [1.75, 3],
  balustrade: 1.05,
};

const condo: TypeStyle = {
  colors: BASE_COLORS,
  typical: condoTypical,
  long: condoLong,
  lobby: lobby(),
  entrance: lobby("glass", 2.2),
  retail,
  roof: "tank",
  parapet: 1.1,
};

/** Cream walls; balconies framed by full-height wall piers every 3 m, punched windows on the short faces. */
const servicedApartment: TypeStyle = {
  ...condo,
  colors: { ...BASE_COLORS, wall: 0xe2d3b8, slab: 0xf6efe2, frame: 0xa88f6c, glass: 0x50636f },
  typical: {
    ...condoTypical,
    sill: 1.0,
    piers: [{ at: 0, width: 1.4, front: 0, mat: "wall" }],
    mullions: [],
  },
  long: {
    ...condoLong,
    recess: 1.0,
    bay: 3,
    piers: [{ at: 0, width: 0.9, front: 0, mat: "wall" }],
    mullions: [1.95],
  },
};

const hotel: TypeStyle = {
  colors: { ...BASE_COLORS, wall: 0xd8c2a0, slab: 0xe8dbc4, frame: 0xefe6d6, glass: 0x405563 },
  typical: {
    recess: 0.55,
    sill: 1.0,
    sillMat: "wall",
    head: 0.55,
    headMat: "wall",
    glassMat: "glass",
    bay: 4,
    // Slim fin flush with the outer line, then shallow wall panels either side of a 1.9 m window.
    piers: [
      { at: 0, width: 0.3, front: 0, mat: "frame" },
      { at: 0.3, width: 0.75, front: 0.3, mat: "wall" },
      { at: 2.95, width: 1.05, front: 0.3, mat: "wall" },
    ],
    mullions: [],
  },
  lobby: lobby(),
  entrance: lobby("glass", 3),
  retail,
  roof: "pool",
  parapet: 1.2,
};

const office: TypeStyle = {
  colors: { ...BASE_COLORS, wall: 0x3c4b57, slab: 0x4a5a67, frame: 0x27313a, glass: 0x5d7d93 },
  typical: {
    recess: 0.2,
    sill: 0.85,
    sillMat: "wall",
    head: 0,
    headMat: "wall",
    glassMat: "glass",
    bay: 1.5,
    piers: [],
    mullions: [0],
  },
  lobby: { ...lobby(), headMat: "frame" },
  entrance: { ...lobby("glass", 3), headMat: "frame" },
  retail,
  roof: "crown",
  parapet: 2.4,
};

const STYLES: Record<BuildingTypeId, TypeStyle> = {
  condo,
  "serviced-apartment": servicedApartment,
  hotel,
  office,
  "mixed-use": condo,
};

export function styleFor(type: BuildingTypeId): TypeStyle {
  return STYLES[type] ?? condo;
}
