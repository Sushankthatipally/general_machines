"use client";

/**
 * The open-land results on screen, for the map layer: the list sets them, the map draws them
 * and flies to the focused one. Kept apart from the main store so land search stays self-contained.
 */
import { create } from "zustand";
import type { LngLat } from "../types";
import type { OpenLandHit } from "./search";

interface LandSearchState {
  hits: OpenLandHit[];
  /** The result to fly to and highlight; `at` changes on every Show so a second tap flies again. */
  focus: { id: string; ring: LngLat[]; at: number } | null;
  setHits: (hits: OpenLandHit[]) => void;
  show: (hit: OpenLandHit) => void;
  clear: () => void;
}

export const useLandSearch = create<LandSearchState>()((set) => ({
  hits: [],
  focus: null,
  setHits: (hits) => set({ hits, focus: null }),
  show: (hit) => set({ focus: { id: hit.id, ring: hit.ring, at: Date.now() } }),
  clear: () => set({ hits: [], focus: null }),
}));
