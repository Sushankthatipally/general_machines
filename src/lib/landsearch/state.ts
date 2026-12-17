"use client";

/**
 * The open-land results on screen, for the map layer: the list sets them, the map draws them
 * and flies to the focused one. Kept apart from the main store so land search stays self-contained.
 */
import { create } from "zustand";
import type { LngLat } from "../types";
import type { OpenLandMatch } from "./search";

interface LandSearchState {
  matches: OpenLandMatch[];
  /** The result to fly to and highlight; `at` changes on every Show so a second tap flies again. */
  focus: { id: string; ring: LngLat[]; at: number } | null;
  setMatches: (matches: OpenLandMatch[]) => void;
  show: (m: OpenLandMatch) => void;
  clear: () => void;
}

export const useLandSearch = create<LandSearchState>()((set) => ({
  matches: [],
  focus: null,
  setMatches: (matches) => set({ matches, focus: null }),
  show: (m) => set({ focus: { id: m.parcel.id, ring: m.ring, at: Date.now() } }),
  clear: () => set({ matches: [], focus: null }),
}));
