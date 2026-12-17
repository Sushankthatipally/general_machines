/**
 * Rules for zone ย.8 (high-density residential) under the 2013 (B.E. 2556) Bangkok City Plan,
 * plus the national and Bangkok building rules that shape a condo there.
 *
 * Each record carries its source clause and confidence. The UI lists these same records,
 * so the rules list cannot drift from what the engine applies. A second building type is
 * added as more records (appliesTo) and more numbers below, not new code paths.
 */
import type { BuildingTypeId, RuleRecord, RuleSource } from "../types";

const CITY_PLAN = "Bangkok City Plan 2556 (Royal Gazette vol. 130, part 41 Kor, 16 May 2013)";
const MR55 = "Ministerial Regulation 55 (2000)";
const MR33 = "Ministerial Regulation 33 (1992), as amended by No. 50 (1997)";
const BKK = "Bangkok Building Control Ordinance 2544 (2001)";

const MR55_URL = "https://lawplayer.com/th/act/pythainlp_0eaea6d852477b7f";
const MR33_URL = "https://lawplayer.com/th/act/pythainlp_8663640b2f6f8998";
const BKK_URL = "https://lawplayer.com/th/act/pythainlp_913eb25903dfb0d1";

const src = (document: string, clause: string, url?: string): RuleSource => (url ? { document, clause, url } : { document, clause });

/** Numbers the engine uses. Each one is stated in a record below. */
export const Y8 = {
  far: 6,
  /** Zoning open space as a share of total floor area. */
  osrOfFloorArea: 0.05,
  /** Share of the required open space that must be permeable and planted. */
  permeableShare: 0.5,
  /** Building-law open space as a share of land and of the largest floor: 30% residential, 10% other. */
  openSpace: {
    residential: { land: 0.3, largestFloor: 0.3 },
    other: { land: 0.1, largestFloor: 0.1 },
  },
  /** Office floor area by the right-of-way of the road the plot faces (clause 15 (12)). Over 10,000 sqm is banned. */
  officeTiers: [
    { roadM: 30, maxSqm: 10_000 },
    { roadM: 16, maxSqm: 5_000 },
    { roadM: 12, maxSqm: 2_000 },
    { roadM: 0, maxSqm: 1_000 },
  ],
  /** Clause 15 (8), (11) and (12) lift their road conditions within this distance of a mass-transit station. */
  stationM: 500,
  /** Hotels over this many rooms need a road of hotelRoadM or more (clause 15 (8)). */
  hotel: { maxRooms: 50, roadM: 16, eiaRooms: 80 },
  /** Commercial floor area by road (clause 15 (11)): over 5,000 sqm needs 16 m, over 10,000 sqm needs 30 m. */
  commerceTiers: [
    { roadM: 30, maxSqm: Infinity },
    { roadM: 16, maxSqm: 10_000 },
    { roadM: 0, maxSqm: 5_000 },
  ],
  /** A mixed-use design puts shops on this many floors at the bottom. */
  retailFloors: 2,
  /** At this height and above a building is a high-rise (MR33 clause 1). */
  highRiseM: 23,
  /** At this total floor area and above a building is very large (MR33 clause 1). */
  veryLargeSqm: 10_000,
  /** High-rise or very large buildings keep this distance from every boundary and road. */
  highRiseClearanceM: 6,
  frontage: { minLengthM: 12, minRoadM: 10, bigRoadM: 18, bigAreaSqm: 30_000 },
  side: { lowM: 2, highM: 3, stepHeightM: 9, stepStorey: 3 },
  clearSpace: { lowM: 1, highM: 2, stepHeightM: 15 },
  parking: { minUnitSqm: 60, perUnit: 1 },
  /** Large building: 2,000 sqm or more in total or on one floor, or 15 m or taller with over 1,000 sqm. */
  largeBuilding: { areaSqm: 2_000, heightM: 15, tallAreaSqm: 1_000, sqmPerSpace: 120 },
  eia: { units: 80, floorAreaSqm: 4_000 },
  /** Two roads of different widths: the wider road's height plane applies within 60 m of it. */
  corner: { reachM: 60, maxWideFrontageM: 60, maxNarrowSideM: 60 },
} as const;

/** Front setback from the plot boundary for a road of right-of-way width w (MR55 clause 41). */
export function frontSetbackM(w: number): number {
  if (w < 10) return Math.max(0, 6 - w / 2); // 6 m from the road centreline
  if (w <= 20) return w / 10;
  return 2;
}

/** Side and rear distance for walls with openings, by the building's height and storeys. */
export function sideSetbackM(buildingTopM: number, floorToFloorM: number): number {
  const s = Y8.side;
  const storeys = Math.ceil(buildingTopM / floorToFloorM - 1e-9);
  return buildingTopM > s.stepHeightM || storeys >= s.stepStorey ? s.highM : s.lowM;
}

/** True for a "large building" under the Bangkok parking rules (definition not yet confirmed). */
export function isLargeBuilding(totalSqm: number, largestFloorSqm: number, heightM: number): boolean {
  const l = Y8.largeBuilding;
  return totalSqm >= l.areaSqm || largestFloorSqm >= l.areaSqm || (heightM >= l.heightM && totalSqm > l.tallAreaSqm);
}

/** Largest office floor area allowed on a plot facing a road of right-of-way w, without a nearby station. */
export function officeCapSqm(w: number): number {
  return Y8.officeTiers.find((t) => w >= t.roadM)!.maxSqm;
}

/** Largest commercial floor area on a plot facing a road of right-of-way w, without a nearby station. */
export function commerceCapSqm(w: number): number {
  return Y8.commerceTiers.find((t) => w >= t.roadM)!.maxSqm;
}

export type OpenSpaceBasis = keyof typeof Y8.openSpace;

export interface UseProfile {
  label: string;
  /** Floor-to-floor height assumed when the user has not set one. */
  floorToFloorM: number;
  /** Which building-law open-space share applies. */
  openSpace: OpenSpaceBasis;
  /** Size of one unit or hotel room, and the share of floor area that is sellable or lettable. */
  avgUnitSqm: number;
  netToGross: number;
  /** What the design counts: homes, hotel rooms or nothing. */
  counts: "units" | "rooms" | "none";
}

/**
 * Each building type the engine handles. A hotel counts as residential for open space: the
 * building law's residential building covers stays that are temporary, so the 30% share is the safe reading.
 */
export const USES: Record<BuildingTypeId, UseProfile> = {
  condo: { label: "Condo", floorToFloorM: 3.2, openSpace: "residential", avgUnitSqm: 35, netToGross: 0.75, counts: "units" },
  "serviced-apartment": {
    label: "Serviced apartment",
    floorToFloorM: 3.2,
    openSpace: "residential",
    avgUnitSqm: 35,
    netToGross: 0.75,
    counts: "units",
  },
  "mixed-use": { label: "Shops with condo above", floorToFloorM: 3.4, openSpace: "residential", avgUnitSqm: 35, netToGross: 0.75, counts: "units" },
  hotel: { label: "Hotel", floorToFloorM: 3.3, openSpace: "residential", avgUnitSqm: 32, netToGross: 0.65, counts: "rooms" },
  office: { label: "Office", floorToFloorM: 3.6, openSpace: "other", avgUnitSqm: 35, netToGross: 0.75, counts: "none" },
};

export const BUILDING_TYPES = Object.keys(USES) as BuildingTypeId[];

/** Floor-to-floor height assumed when the user has not set one. */
export const DEFAULT_FLOOR_TO_FLOOR_M = Object.fromEntries(BUILDING_TYPES.map((t) => [t, USES[t].floorToFloorM])) as Record<
  BuildingTypeId,
  number
>;

/** Rooms in a hotel of this floor area: lettable area (whole sqm) over the room size. */
export function hotelRooms(gfaSqm: number, roomSqm: number, netToGross: number): number {
  return roomSqm > 0 ? Math.floor(Math.round(gfaSqm * netToGross) / roomSqm) : 0;
}

/** Most floor area (whole sqm) that still holds no more than 50 rooms, for this room size and net share. */
export function hotelSmallCapSqm(roomSqm: number, netToGross: number): number {
  let g = Math.floor(((Y8.hotel.maxRooms + 1) * roomSqm) / netToGross);
  while (g > 0 && hotelRooms(g, roomSqm, netToGross) > Y8.hotel.maxRooms) g--;
  return g;
}

const ALL: BuildingTypeId[] = ["condo", "serviced-apartment", "mixed-use", "hotel", "office"];
/** Types that use the residential (30%) open-space records. */
const RES_OPEN: BuildingTypeId[] = ["condo", "serviced-apartment", "mixed-use", "hotel"];
/** Types sold or let as homes, counted in units. */
const HOMES: BuildingTypeId[] = ["condo", "serviced-apartment", "mixed-use"];

/** Clear space all round the building (Bangkok ordinance clause 55). */
export function clearSpaceM(buildingTopM: number): number {
  return buildingTopM > Y8.clearSpace.stepHeightM ? Y8.clearSpace.highM : Y8.clearSpace.lowM;
}

export const RULES: RuleRecord[] = [
  {
    id: "land-use",
    nameEn: "Homes allowed in ย.8",
    nameTh: "การใช้ประโยชน์ที่ดินประเภท ย.8",
    valueText: "Allowed on any road width",
    whatItDoes: "ย.8 lists no ban or road condition for condos or apartments, so only the building rules below limit them.",
    kind: "check",
    toggleable: false,
    appliesTo: HOMES,
    source: src(CITY_PLAN, "clause 15, items (1) to (31)"),
    confidence: "verified",
  },
  {
    id: "far",
    nameEn: "Floor area ratio",
    nameTh: "อัตราส่วนพื้นที่อาคารรวมต่อพื้นที่ดิน (FAR)",
    valueText: "FAR 6 : 1",
    whatItDoes: "Caps total floor area at 6 times the plot area.",
    kind: "check",
    toggleable: false,
    appliesTo: ALL,
    source: src(CITY_PLAN, "clause 15, paragraph 2 (1)"),
    confidence: "verified",
  },
  {
    id: "osr",
    nameEn: "Open space ratio (zoning)",
    nameTh: "อัตราส่วนของที่ว่างต่อพื้นที่อาคารรวม (OSR)",
    valueText: "Open space at least 5% of total floor area",
    whatItDoes: "Needs open land equal to 5% of the floor area built, and never less than the building-law minimum.",
    kind: "check",
    toggleable: false,
    appliesTo: ALL,
    source: src(CITY_PLAN, "clause 15, paragraph 2 (2)"),
    confidence: "verified",
  },
  {
    id: "permeable",
    nameEn: "Permeable planted area",
    nameTh: "พื้นที่น้ำซึมผ่านได้เพื่อปลูกต้นไม้",
    valueText: "At least 50% of the open space",
    whatItDoes: "Half of the required open space must let water through and be planted. Applied to the required open space.",
    kind: "check",
    toggleable: false,
    appliesTo: ALL,
    source: src(CITY_PLAN, "clause 15, paragraph 2 (2)"),
    confidence: "verified",
  },
  {
    id: "open-space-land",
    nameEn: "Open space, 30% of land",
    nameTh: "ที่ว่างไม่น้อยกว่าร้อยละ 30 ของพื้นที่ดิน",
    valueText: "At least 30% of the plot",
    whatItDoes: "Caps the building's footprint at 70% of the plot. Stricter than the national 30%-of-largest-floor rule, so it governs.",
    kind: "check",
    toggleable: false,
    appliesTo: RES_OPEN,
    source: src(`${BKK}; ${MR33}`, "Bangkok clause 52 (1); MR33 clause 6 (1)", BKK_URL),
    confidence: "secondary",
  },
  {
    id: "open-space-floor",
    nameEn: "Open space, 30% of largest floor",
    nameTh: "ที่ว่างไม่น้อยกว่าร้อยละ 30 ของพื้นที่ชั้นที่มากที่สุด",
    valueText: "At least 30% of the largest floor",
    whatItDoes: "National rule for residential buildings. Shown beside the Bangkok rule; the stricter one binds.",
    kind: "check",
    toggleable: false,
    appliesTo: RES_OPEN,
    source: src(MR55, "clause 33 (1)", MR55_URL),
    confidence: "secondary",
  },
  {
    id: "office-floor-area",
    nameEn: "Office size by road width",
    nameTh: "สำนักงานตามขนาดเขตทาง",
    valueText: "Up to 1,000 sqm on any road; 2,000 sqm on 12 m; 5,000 sqm on 16 m; 10,000 sqm on 30 m. Never over 10,000 sqm",
    whatItDoes:
      "Caps office floor area by the right-of-way of the road the plot faces. Gazette: (ก) เกิน 1,000 แต่ไม่เกิน 2,000 ตารางเมตร ... เขตทางไม่น้อยกว่า 12 เมตร; (ข) เกิน 2,000 แต่ไม่เกิน 5,000 ... 16 เมตร; (ค) เกิน 5,000 แต่ไม่เกิน 10,000 ... 30 เมตร. We count total floor area as business area, which is stricter.",
    kind: "check",
    toggleable: false,
    appliesTo: ["office"],
    source: src(CITY_PLAN, "clause 15 (12) (ก) to (ค)"),
    confidence: "verified",
  },
  {
    id: "office-station",
    nameEn: "Office near a mass-transit station",
    nameTh: "สำนักงานภายในระยะ 500 เมตร จากสถานีรถไฟฟ้า",
    valueText: "Within 500 m of a station, up to 10,000 sqm on any road",
    whatItDoes:
      "Gazette: หรือตั้งอยู่ภายในระยะ 500 เมตร จากบริเวณโดยรอบสถานีรถไฟฟ้าขนส่งมวลชน. Checked from the distance between the plot's centre and the nearest BTS, MRT, Airport Rail Link or SRT Red Line station.",
    kind: "check",
    toggleable: false,
    appliesTo: ["office"],
    source: src(CITY_PLAN, "clause 15 (12) (ก) to (ค)"),
    confidence: "verified",
  },
  {
    id: "open-space-land-office",
    nameEn: "Open space, 10% of land",
    nameTh: "ที่ว่างไม่น้อยกว่าร้อยละ 10 ของพื้นที่ดิน",
    valueText: "At least 10% of the plot",
    whatItDoes: "Building-law open space for a non-residential building. The zoning 5% of floor area usually binds instead.",
    kind: "check",
    toggleable: false,
    appliesTo: ["office"],
    source: src(MR33, "clause 6 (2)", MR33_URL),
    confidence: "secondary",
  },
  {
    id: "open-space-floor-office",
    nameEn: "Open space, 10% of largest floor",
    nameTh: "ที่ว่างไม่น้อยกว่าร้อยละ 10 ของพื้นที่ชั้นที่มากที่สุด",
    valueText: "At least 10% of the largest floor",
    whatItDoes: "National rule for non-residential buildings. Shown beside the others; the stricter one binds.",
    kind: "check",
    toggleable: false,
    appliesTo: ["office"],
    source: src(MR55, "clause 33 (2)", MR55_URL),
    confidence: "secondary",
  },
  {
    id: "front-setback",
    nameEn: "Front setback from the road",
    nameTh: "ระยะร่นแนวอาคารจากถนนสาธารณะ",
    valueText: "Road under 10 m: 6 m from the centreline. 10 to 20 m: 1/10 of the width. Over 20 m: 2 m",
    whatItDoes: "Keeps the building back from each road edge by a depth set by the road's width.",
    kind: "envelope",
    toggleable: true,
    appliesTo: ALL,
    source: src(`${MR55}; ${BKK}`, "MR55 clause 41; Bangkok clause 50", MR55_URL),
    confidence: "secondary",
  },
  {
    id: "road-height",
    nameEn: "Height limit from road width",
    nameTh: "ความสูงของอาคารตามความกว้างถนน",
    valueText: "Height at any point at most 2 x the distance to the far side of the road",
    whatItDoes: "Slopes the envelope back from the road: the higher the floor, the further it must sit from the road.",
    kind: "envelope",
    toggleable: true,
    appliesTo: ALL,
    source: src(`${MR55}; ${BKK}`, "MR55 clause 44; Bangkok clause 49", MR55_URL),
    confidence: "secondary",
  },
  {
    id: "corner-plot",
    nameEn: "Two roads: use the wider road",
    nameTh: "อาคารริมถนนสาธารณะสองสายที่กว้างไม่เท่ากัน",
    valueText: "Within 60 m of the wider road, height follows the wider road",
    whatItDoes:
      "On a plot facing two roads of different widths, the narrower road's height limit is replaced by the wider road's within 60 m of it. Needs the frontage on the wider road and the side along the narrower road to be 60 m or less. Both front setbacks still apply.",
    kind: "envelope",
    toggleable: true,
    appliesTo: ALL,
    source: src(MR55, "clauses 45 and 46", MR55_URL),
    confidence: "secondary",
  },
  {
    id: "side-setback",
    nameEn: "Side and rear setback",
    nameTh: "ระยะห่างจากแนวเขตที่ดิน",
    valueText: "2 m for buildings up to 9 m and 2 storeys; 3 m above that, up to 23 m",
    whatItDoes: "Keeps walls with windows, doors or vents back from the neighbours. We assume every wall has openings.",
    kind: "envelope",
    toggleable: true,
    appliesTo: ALL,
    source: src(`${MR55}; ${BKK}`, "MR55 clause 50; Bangkok clause 54", MR55_URL),
    confidence: "secondary",
  },
  {
    id: "clear-space",
    nameEn: "Clear space around the building",
    nameTh: "ที่ว่างโดยรอบอาคาร",
    valueText: "1 m for buildings up to 15 m; 2 m above",
    whatItDoes: "A minimum gap on every side, including the road side. Matters where the road setback is under 2 m.",
    kind: "envelope",
    toggleable: true,
    appliesTo: ALL,
    source: src(BKK, "clause 55", BKK_URL),
    confidence: "secondary",
  },
  {
    id: "high-rise-definition",
    nameEn: "High-rise and very large buildings",
    nameTh: "อาคารสูงและอาคารขนาดใหญ่พิเศษ",
    valueText: "High-rise: 23 m or taller. Very large: 10,000 sqm or more",
    whatItDoes: "Sets which rules apply. Under 23 m and under 10,000 sqm uses the low-rise envelope; otherwise the high-rise one.",
    kind: "check",
    toggleable: false,
    appliesTo: ALL,
    source: src(MR33, "clause 1", MR33_URL),
    confidence: "secondary",
  },
  {
    id: "high-rise-clearance",
    nameEn: "High-rise 6 m clearance",
    nameTh: "ระยะห่างอาคารสูงจากเขตที่ดินและถนน 6 เมตร",
    valueText: "6 m from every boundary and road, at every level",
    whatItDoes: "A high-rise or very large building keeps a 6 m ring from the ground up, mostly for the fire-truck road.",
    kind: "envelope",
    toggleable: true,
    appliesTo: ALL,
    source: src(MR33, "clause 4", MR33_URL),
    confidence: "secondary",
  },
  {
    id: "high-rise-frontage",
    nameEn: "Road frontage for high-rise",
    nameTh: "ที่ดินติดถนนสาธารณะสำหรับอาคารสูง",
    valueText: "One plot side at least 12 m long on a road of 10 m or more; 18 m road above 30,000 sqm",
    whatItDoes: "Without it, the building must stay under 23 m and under 10,000 sqm.",
    kind: "check",
    toggleable: false,
    appliesTo: ALL,
    source: src(MR33, "clause 2", MR33_URL),
    confidence: "secondary",
  },
  {
    id: "road-link",
    nameEn: "Road links to another 10 m road",
    nameTh: "ถนนเชื่อมต่อถนนสาธารณะอื่นกว้างไม่น้อยกว่า 10 เมตร",
    valueText: "The frontage road must run, at least 10 m wide, to another public road of 10 m or more",
    whatItDoes: "Not checked from map data. Check it by hand for a high-rise or very large building.",
    kind: "check",
    toggleable: false,
    appliesTo: ALL,
    source: src(MR33, "clause 2", MR33_URL),
    confidence: "secondary",
  },
  {
    id: "parking",
    nameEn: "Parking",
    nameTh: "ที่จอดรถยนต์",
    valueText: "1 space per unit when units are 60 sqm or more",
    whatItDoes: "Counts the spaces needed from the unit count. Parking is not laid out.",
    kind: "check",
    toggleable: false,
    appliesTo: HOMES,
    source: src(BKK, "clause 83 (3) and 84 (3)", BKK_URL),
    confidence: "secondary",
  },
  {
    id: "parking-large",
    nameEn: "Parking for a large building",
    nameTh: "ที่จอดรถยนต์สำหรับอาคารขนาดใหญ่",
    valueText: "1 space per 120 sqm of floor area",
    whatItDoes:
      "Applies to a large building (2,000 sqm or more, or 15 m or taller with over 1,000 sqm). The larger of this and the unit rule counts. Unconfirmed against the ordinance text.",
    kind: "check",
    toggleable: false,
    appliesTo: RES_OPEN,
    source: src(BKK, "parking clauses for large buildings (clause number unconfirmed)", BKK_URL),
    confidence: "secondary",
  },
  {
    id: "parking-office",
    nameEn: "Parking for an office",
    nameTh: "ที่จอดรถยนต์สำหรับสำนักงาน",
    valueText: "Not counted",
    whatItDoes: "Office parking depends on rules we have not verified, so it is not counted. Check it by hand.",
    kind: "check",
    toggleable: false,
    appliesTo: ["office"],
    source: src(BKK, "parking clauses (not verified for offices)", BKK_URL),
    confidence: "secondary",
  },
  {
    id: "eia",
    nameEn: "Environmental impact report",
    nameTh: "รายงานการวิเคราะห์ผลกระทบสิ่งแวดล้อม (EIA)",
    valueText: "80 units or more, or 4,000 sqm or more",
    whatItDoes: "Likely needed, check. The threshold is not yet confirmed against the notice itself.",
    kind: "check",
    toggleable: false,
    appliesTo: HOMES,
    source: src(
      "Enhancement and Conservation of National Environmental Quality Act 2535, as amended 2561",
      "section 48 and the Ministry notice of 19 Nov 2561",
      "https://www.onep.go.th/eia/",
    ),
    confidence: "secondary",
  },
  {
    id: "hotel-rooms",
    nameEn: "Hotel size by road width",
    nameTh: "โรงแรมที่มีห้องพักเกิน 50 ห้อง",
    valueText: "Up to 50 rooms on any road; more needs a 16 m road or a station within 500 m",
    whatItDoes:
      "Gazette: โรงแรม ... ที่มีจำนวนห้องพักเกิน 50 ห้อง เว้นแต่ที่ตั้งอยู่ริมถนนสาธารณะที่มีขนาดเขตทางไม่น้อยกว่า 16 เมตร หรือตั้งอยู่ภายในระยะ 500 เมตร จากบริเวณโดยรอบสถานีรถไฟฟ้าขนส่งมวลชน. On a narrower road and over 500 m from a station (measured from the plot's centre), the hotel is capped at 50 rooms.",
    kind: "check",
    toggleable: false,
    appliesTo: ["hotel"],
    source: src(CITY_PLAN, "clause 15 (8)"),
    confidence: "verified",
  },
  {
    id: "hotel-parking",
    nameEn: "Parking for a hotel",
    nameTh: "ที่จอดรถยนต์สำหรับโรงแรม",
    valueText: "Not counted",
    whatItDoes: "Hotel parking is set per room by rules we have not verified, so it is not counted. Check it by hand.",
    kind: "check",
    toggleable: false,
    appliesTo: ["hotel"],
    source: src(BKK, "parking clauses (not verified for hotels)", BKK_URL),
    confidence: "secondary",
  },
  {
    id: "hotel-eia",
    nameEn: "Environmental impact report for a hotel",
    nameTh: "รายงานการวิเคราะห์ผลกระทบสิ่งแวดล้อม (EIA) โรงแรม",
    valueText: "80 rooms or more",
    whatItDoes: "Likely needed, check. The hotel threshold is commonly cited but not confirmed against the notice.",
    kind: "check",
    toggleable: false,
    appliesTo: ["hotel"],
    source: src(
      "Enhancement and Conservation of National Environmental Quality Act 2535, as amended 2561",
      "section 48 and the Ministry notice of 19 Nov 2561",
      "https://www.onep.go.th/eia/",
    ),
    confidence: "secondary",
  },
  {
    id: "commerce-floor-area",
    nameEn: "Shop floor area by road width",
    nameTh: "พาณิชยกรรมตามขนาดเขตทาง",
    valueText: "Up to 5,000 sqm on any road; 10,000 sqm on 16 m; more on 30 m",
    whatItDoes:
      "Caps the shop floors of a mixed-use building. Gazette: การประกอบพาณิชยกรรมที่มีพื้นที่ประกอบการเกิน 5,000 ตารางเมตร เว้นแต่ (ก) ... ไม่เกิน 10,000 ตารางเมตร ... เขตทางไม่น้อยกว่า 16 เมตร; (ข) เกิน 10,000 ตารางเมตร ... 30 เมตร, or within 500 m of a station (measured from the plot's centre), with no limit. We count the shop floors' total floor area as business area, which is stricter.",
    kind: "check",
    toggleable: false,
    appliesTo: ["mixed-use"],
    source: src(CITY_PLAN, "clause 15 (11) (ก) and (ข)"),
    confidence: "verified",
  },
  {
    id: "serviced-licence",
    nameEn: "Hotel licence for short stays",
    nameTh: "ใบอนุญาตประกอบธุรกิจโรงแรม",
    valueText: "Stays under a month need a hotel licence",
    whatItDoes:
      "Letting rooms by the day or week counts as a hotel under the Hotel Act, and then the hotel road rule applies (over 50 rooms needs a 16 m road). Monthly letting stays an apartment. Not checked: it depends on how you let the rooms.",
    kind: "check",
    toggleable: false,
    appliesTo: ["serviced-apartment"],
    source: src("Hotel Act 2547 (2004)", "section 4, definition of hotel"),
    confidence: "secondary",
  },
];

export const ruleById = new Map(RULES.map((r) => [r.id, r]));
