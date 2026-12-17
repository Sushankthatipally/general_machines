"use client";

import { create } from "zustand";
import type { Assumptions, BuildingTypeId, DesignId, LngLat, RoadEdge, RuleId, WidthSource } from "./types";

/** A road edge as the user is editing it. Width stays empty until known or typed. */
export interface RoadEdgeDraft {
  edgeIndex: number;
  widthM: number | null;
  widthSource: WidthSource;
  roadName?: string;
}

export type DrawMode = "idle" | "drawing" | "editing";

export interface Layers {
  envelope: boolean;
  neighbours: boolean;
}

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
  /** Bumped to ask the map to move the camera. */
  cameraRequest: { kind: "top" | "reset"; at: number } | null;

  setRing: (ring: LngLat[]) => void;
  setMode: (mode: DrawMode) => void;
  clearPlot: () => void;
  toggleRoadEdge: (edgeIndex: number, prefill?: Omit<RoadEdgeDraft, "edgeIndex">) => void;
  setRoads: (roads: RoadEdgeDraft[]) => void;
  setRoadWidth: (edgeIndex: number, widthM: number | null) => void;
  setBuildingType: (t: BuildingTypeId) => void;
  toggleRule: (id: RuleId) => void;
  enableAllRules: () => void;
  setAssumption: <K extends keyof Assumptions>(key: K, value: Assumptions[K] | undefined) => void;
  selectDesign: (id: DesignId | null) => void;
  selectVertex: (i: number | null) => void;
  setLayer: (key: keyof Layers, on: boolean) => void;
  requestCamera: (kind: "top" | "reset") => void;
  setZone: (zone: GeoJSON.FeatureCollection | null) => void;
}

export const useStore = create<State>()((set) => ({
  ring: [],
  roads: [],
  buildingType: "condo",
  disabledRules: [],
  assumptions: {},

  mode: "idle",
  selectedDesignId: null,
  selectedVertex: null,
  layers: { envelope: true, neighbours: true },
  cameraRequest: null,
  zone: null,

  setRing: (ring) => set({ ring }),
  setMode: (mode) => set({ mode }),
  clearPlot: () => set({ ring: [], roads: [], mode: "idle", selectedVertex: null }),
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
  toggleRule: (id) =>
    set((s) => ({
      disabledRules: s.disabledRules.includes(id) ? s.disabledRules.filter((r) => r !== id) : [...s.disabledRules, id],
    })),
  enableAllRules: () => set({ disabledRules: [] }),
  setAssumption: (key, value) => set((s) => ({ assumptions: { ...s.assumptions, [key]: value } })),
  selectDesign: (selectedDesignId) => set({ selectedDesignId }),
  selectVertex: (selectedVertex) => set({ selectedVertex }),
  setLayer: (key, on) => set((s) => ({ layers: { ...s.layers, [key]: on } })),
  requestCamera: (kind) => set({ cameraRequest: { kind, at: Date.now() } }),
  setZone: (zone) => set({ zone }),
}));

/** Road edges ready for the engine: only those with a usable width. */
export function completeRoads(roads: RoadEdgeDraft[]): RoadEdge[] {
  return roads
    .filter((r): r is RoadEdgeDraft & { widthM: number } => r.widthM !== null && r.widthM > 0)
    .map((r) => ({ edgeIndex: r.edgeIndex, widthM: r.widthM, widthSource: r.widthSource, roadName: r.roadName }));
}
