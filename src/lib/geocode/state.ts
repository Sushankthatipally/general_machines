"use client";

/**
 * Where the map should fly next. The search box and the chat call go(); the map subscribes, flies
 * there and drops a pin. `at` changes on every call, so picking the same place twice flies again.
 */
import { create } from "zustand";

export interface GotoTarget {
  lng: number;
  lat: number;
  zoom?: number;
  label?: string;
  at: number;
}

interface MapGotoState {
  target: GotoTarget | null;
  go: (t: Omit<GotoTarget, "at">) => void;
}

export const useMapGoto = create<MapGotoState>()((set) => ({
  target: null,
  go: (t) => set({ target: { ...t, at: Date.now() } }),
}));
