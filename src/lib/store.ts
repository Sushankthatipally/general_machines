"use client";

import { create } from "zustand";
import type { Assumptions, BuildingTypeId, DesignId, LngLat, PlotInput, RoadEdge, RuleId, WidthSource } from "./types";
import { plotAt } from "./geometry/plotAt";
import type { UseSuggestion } from "./suggest";
import { nearestRoad } from "./roadsNearby";

export interface MakePlotOptions {
  center: LngLat;
  widthM?: number;
  depthM?: number;
  areaSqm?: number;
  buildingType?: BuildingTypeId;
}

/** localStorage flag: the user has edited a plot, so the editing tips stay hidden. Read by the map hint. */
export const EDIT_TIPS_KEY = "plotline.edit-tips-seen";

const round7 = (v: number) => Math.round(v * 1e7) / 1e7;

export type MakePlotResult = { ok: true; roadName?: string; roadWidthM?: number } | { ok: false; reason: string };

/** A road edge as the user is editing it. Width stays empty until known or typed. */
export interface RoadEdgeDraft {
  edgeIndex: number;
  widthM: number | null;
  widthSource: WidthSource;
  roadName?: string;
}

export type DrawMode = "idle" | "drawing" | "editing";

/** What the map shows. Each legend row switches one of these. */
export interface Layers {
  design: boolean;
  envelope: boolean;
  /** Road edges drawn in the road colour with their width label. */
  roads: boolean;
  /** Neighbouring buildings with a mapped height, and those with an estimated one. */
  mapped: boolean;
  estimated: boolean;
  /** Draw buildings with an estimated height a little lighter, so the two kinds can be told apart. */
  heightTint: boolean;
  transit: boolean;
  /** Draw the buildings standing on the plot as ghosts instead of hiding them. */
  existing: boolean;
}

export interface SiteIssues {
  /** Public roads running through the plot, each with an edge it could front instead. */
  roadsCrossing: { name: string; frontage?: RoadEdgeDraft }[];
  water: boolean;
  buildingsOnPlot: number;
}

/** Basemap look. "auto" follows the light or dark theme. */
export type MapView = "auto" | "map" | "dark" | "satellite";

interface State {
  ring: LngLat[];
  roads: RoadEdgeDraft[];
  buildingType: BuildingTypeId;
  disabledRules: RuleId[];
  assumptions: Partial<Assumptions>;

  mode: DrawMode;
  selectedDesignId: DesignId | null;
  selectedVertex: number | null;
  layers: Layers;
  /** The ย.8 zone outline, when the site data has it. */
  zone: GeoJSON.FeatureCollection | null;
  mapView: MapView;
  /** Bumped by the Done button to finish the polygon being drawn. */
  finishRequest: number;
  /** Whether the camera is tilted (3D) or looking straight down. Set by the map. */
  is3D: boolean;
  /** Orbit mode: a one-finger or left drag turns and tilts the camera around the plot instead of panning. */
  orbit: boolean;
  /** Full-screen photoreal 3D view (Google 3D tiles) is open. */
  photoreal: boolean;
  /** Site checks for the current plot, filled in by the map. */
  site: SiteIssues;
  /** Bumped to ask the map to move the camera. */
  cameraRequest: { kind: "top" | "reset"; at: number } | null;
  /** A spot the user marked on the map, for "make a plot here". Cleared once a plot is made. */
  pin: LngLat | null;
  /** Map editing tips: shown until the first edit ("auto"), or forced on or off. */
  editTips: "auto" | "show" | "hide";
  /** Nearby places to draw on the map, from the Nearby tab's "show on map"; null when off. */
  contextPoints: GeoJSON.FeatureCollection | null;
  setContextPoints: (fc: GeoJSON.FeatureCollection | null) => void;
  /** True while a corner or midpoint handle is being dragged; heavy redraws wait until it ends. */
  draggingCorner: boolean;
  setDraggingCorner: (on: boolean) => void;
  /** The instant for sun and shadows on the 3D map; null when the Sun control is off. */
  sunTime: Date | null;
  setSunTime: (d: Date | null) => void;
  /** The next map click drops the pin. */
  pinMode: boolean;
  /** Centre of the map view, kept up to date by the map. */
  mapCenter: LngLat | null;
  /** Asks the rules list to open and show one rule (and the phone sheet to switch to Rules). */
  ruleRequest: { id: string; at: number } | null;
  /** When "Find open land" was asked for from elsewhere (the real-city view); the plot step opens its search. */
  findLandRequest: number;
  /** Phones: how much of the map the results sheet covers from the bottom, in px; the map centres the plot above it. */
  sheetInsetPx: number;

  setRing: (ring: LngLat[]) => void;
  setMode: (mode: DrawMode) => void;
  clearPlot: () => void;
  toggleRoadEdge: (edgeIndex: number, prefill?: Omit<RoadEdgeDraft, "edgeIndex">) => void;
  setRoads: (roads: RoadEdgeDraft[]) => void;
  setRoadWidth: (edgeIndex: number, widthM: number | null) => void;
  setBuildingType: (t: BuildingTypeId) => void;
  /** A type picked by the user (the dropdown, "Use this"): never overridden by the best-fit default. */
  chooseBuildingType: (t: BuildingTypeId) => void;
  /** True once the user (or a shared link) has set the type for this plot. */
  typeChosenByUser: boolean;
  /** A new plot is waiting for its best-fit type (applied once, when the type results are in). */
  autoTypePending: boolean;
  /** Called when a new plot appears (drawn, sample, made at a pin): the type may default to the best fit. */
  markNewPlot: () => void;
  settleAutoType: () => void;
  /** Every type's result on this plot, best first (from suggestUses), shared by the picker and the advice. */
  typeResults: UseSuggestion[] | null;
  setTypeResults: (r: UseSuggestion[] | null) => void;
  toggleRule: (id: RuleId) => void;
  enableAllRules: () => void;
  setAssumption: <K extends keyof Assumptions>(key: K, value: Assumptions[K] | undefined) => void;
  selectDesign: (id: DesignId | null) => void;
  /** The last design picked that is not the legal-limit reference, so the answer stays on it while the limit shows. */
  realDesignId: DesignId | null;
  selectVertex: (i: number | null) => void;
  setLayer: (key: keyof Layers, on: boolean) => void;
  requestCamera: (kind: "top" | "reset") => void;
  showRule: (id: string) => void;
  requestFindLand: () => void;
  setSheetInset: (px: number) => void;
  setPin: (pin: LngLat | null) => void;
  setPinMode: (on: boolean) => void;
  showEditTips: () => void;
  /** Called on a real plot edit (a corner dragged, a road edge marked): the editing tips step aside. */
  noteUserEdit: () => void;
  setMapCenter: (c: LngLat) => void;
  /**
   * Makes a rectangular plot at a point, facing the nearest mapped road when there is one,
   * and loads it like a drawn plot. Never throws: a bad size comes back as a reason.
   */
  makePlot: (opts: MakePlotOptions) => MakePlotResult;
  setZone: (zone: GeoJSON.FeatureCollection | null) => void;
  setIs3D: (is3D: boolean) => void;
  setOrbit: (orbit: boolean) => void;
  setPhotoreal: (photoreal: boolean) => void;
  setSite: (site: SiteIssues) => void;
  setMapView: (v: MapView) => void;
  requestFinish: () => void;
  /**
   * Merges any engine inputs into the current ones; the results recompute as usual.
   * Assumptions merge key by key. A new plot outline is opened for editing and framed by the camera.
   */
  applyInputs: (partial: Partial<PlotInput>) => void;
}

export const useStore = create<State>()((set, get) => ({
  ring: [],
  roads: [],
  buildingType: "condo",
  disabledRules: [],
  assumptions: {},

  mode: "idle",
  selectedDesignId: null,
  selectedVertex: null,
  layers: { design: true, envelope: true, roads: true, mapped: true, estimated: true, heightTint: false, transit: false, existing: false },
  mapView: "auto",
  finishRequest: 0,
  cameraRequest: null,
  ruleRequest: null,
  findLandRequest: 0,
  sheetInsetPx: 0,
  pin: null,
  pinMode: false,
  sunTime: null,
  draggingCorner: false,
  setDraggingCorner: (draggingCorner) => set({ draggingCorner }),
  setSunTime: (sunTime) => set({ sunTime }),
  contextPoints: null,
  setContextPoints: (contextPoints) => set({ contextPoints }),
  editTips: "auto",
  mapCenter: null,
  zone: null,
  is3D: true,
  orbit: false,
  photoreal: false,
  site: { roadsCrossing: [], water: false, buildingsOnPlot: 0 },

  setRing: (ring) => set({ ring }),
  setMode: (mode) => set({ mode }),
  clearPlot: () =>
    set({ ring: [], roads: [], mode: "idle", selectedVertex: null, site: { roadsCrossing: [], water: false, buildingsOnPlot: 0 } }),
  toggleRoadEdge: (edgeIndex, prefill) =>
    set((s) => {
      const on = s.roads.some((r) => r.edgeIndex === edgeIndex);
      if (on) return { roads: s.roads.filter((r) => r.edgeIndex !== edgeIndex) };
      const draft: RoadEdgeDraft = { edgeIndex, widthM: null, widthSource: "manual", ...prefill };
      return { roads: [...s.roads, draft].sort((a, b) => a.edgeIndex - b.edgeIndex) };
    }),
  setRoads: (roads) => set({ roads }),
  setRoadWidth: (edgeIndex, widthM) =>
    set((s) => ({
      roads: s.roads.map((r) => (r.edgeIndex === edgeIndex ? { ...r, widthM, widthSource: "manual" } : r)),
    })),
  setBuildingType: (buildingType) => set({ buildingType }),
  chooseBuildingType: (buildingType) => set({ buildingType, typeChosenByUser: true, autoTypePending: false }),
  typeChosenByUser: false,
  autoTypePending: false,
  markNewPlot: () => set({ typeChosenByUser: false, autoTypePending: true }),
  settleAutoType: () => set({ autoTypePending: false }),
  typeResults: null,
  setTypeResults: (typeResults) => set({ typeResults }),
  toggleRule: (id) =>
    set((s) => ({
      disabledRules: s.disabledRules.includes(id) ? s.disabledRules.filter((r) => r !== id) : [...s.disabledRules, id],
    })),
  enableAllRules: () => set({ disabledRules: [] }),
  setAssumption: (key, value) => set((s) => ({ assumptions: { ...s.assumptions, [key]: value } })),
  selectDesign: (selectedDesignId) =>
    set(selectedDesignId && selectedDesignId !== "envelope-reference" ? { selectedDesignId, realDesignId: selectedDesignId } : { selectedDesignId }),
  realDesignId: null,
  selectVertex: (selectedVertex) => set({ selectedVertex }),
  setLayer: (key, on) => set((s) => ({ layers: { ...s.layers, [key]: on } })),
  requestCamera: (kind) => set({ cameraRequest: { kind, at: Date.now() } }),
  showRule: (id) => set({ ruleRequest: { id, at: Date.now() } }),
  requestFindLand: () => set({ findLandRequest: Date.now() }),
  setSheetInset: (sheetInsetPx) => set({ sheetInsetPx }),
  setPin: (pin) => set({ pin, pinMode: false }),
  setPinMode: (pinMode) => set({ pinMode }),
  showEditTips: () => set({ editTips: "show" }),
  noteUserEdit: () => {
    if (get().editTips === "hide") return;
    set({ editTips: "hide" });
    try {
      localStorage.setItem(EDIT_TIPS_KEY, "1");
    } catch {
      // Private mode: the tips show again next visit.
    }
  },
  setMapCenter: (mapCenter) => set({ mapCenter }),
  makePlot: ({ center, widthM, depthM, areaSqm, buildingType }) => {
    const road = nearestRoad(center);
    let made: ReturnType<typeof plotAt>;
    try {
      made = plotAt({ center, widthM, depthM, areaSqm, ...(road ? { road } : {}) });
    } catch (err) {
      return { ok: false, reason: err instanceof Error ? err.message : "That plot could not be made." };
    }
    // About 1 cm: the drawing tool rejects coordinates with more decimals than this, and share links keep 7.
    const ring = made.ring.map(([x, y]) => [round7(x), round7(y)] as LngLat);
    // An unnamed road still reads as a road ("Unnamed soi (6 m)"), not as "Edge 1".
    const roads = made.roads.map((r) => ({ ...r, roadName: r.roadName ?? `Unnamed soi (${r.widthM} m)` }));
    if (!buildingType) get().markNewPlot();
    get().applyInputs({ ring, roads, ...(buildingType ? { buildingType } : {}) });
    set({ pin: null, selectedDesignId: null });
    return { ok: true, ...(road?.roadName ? { roadName: road.roadName } : {}), ...(road ? { roadWidthM: road.widthM } : {}) };
  },
  setZone: (zone) => set({ zone }),
  setIs3D: (is3D) => set({ is3D }),
  setOrbit: (orbit) => set({ orbit }),
  setPhotoreal: (photoreal) => set({ photoreal }),
  setSite: (site) => set({ site }),
  setMapView: (mapView) => set({ mapView }),
  requestFinish: () => set((s) => ({ finishRequest: s.finishRequest + 1 })),
  applyInputs: (partial) =>
    set((s) => {
      const next: Partial<State> = {};
      if (partial.ring) {
        next.ring = partial.ring;
        next.selectedVertex = null;
        if (partial.ring.length >= 3) {
          next.mode = "editing";
          next.cameraRequest = { kind: "reset", at: Date.now() };
        }
      }
      const ringLen = (next.ring ?? s.ring).length;
      const onRing = (i: number) => Number.isInteger(i) && i >= 0 && i < ringLen;
      if (partial.roads) {
        // Road edges must sit on the plot; anything else (a stale or crafted link) is dropped.
        next.roads = partial.roads.filter((r) => onRing(r.edgeIndex)).map((r) => ({ ...r }));
      } else if (partial.ring && partial.ring.length !== s.ring.length) {
        next.roads = s.roads.filter((r) => onRing(r.edgeIndex));
      }
      if (partial.buildingType) {
        // A link or a caller that names the type has chosen it; the best-fit default stays out of the way.
        next.buildingType = partial.buildingType;
        next.typeChosenByUser = true;
        next.autoTypePending = false;
      } else if (partial.ring && partial.ring.length >= 3) {
        // A new plot without a type (open land "Use this plot", for example) gets the best-fit default.
        next.typeChosenByUser = false;
        next.autoTypePending = true;
      }
      if (partial.disabledRules) next.disabledRules = [...partial.disabledRules];
      if (partial.assumptions) next.assumptions = { ...s.assumptions, ...partial.assumptions };
      return next;
    }),
}));

/** Road edges ready for the engine: only those with a usable width. */
export function completeRoads(roads: RoadEdgeDraft[]): RoadEdge[] {
  return roads
    .filter((r): r is RoadEdgeDraft & { widthM: number } => r.widthM !== null && r.widthM > 0)
    .map((r) => ({ edgeIndex: r.edgeIndex, widthM: r.widthM, widthSource: r.widthSource, roadName: r.roadName }));
}
