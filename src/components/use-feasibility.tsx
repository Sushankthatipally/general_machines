"use client";

import { createContext, useContext, useMemo, useState } from "react";
import { computeFeasibility } from "@/lib/engine";
import { completeRoads, useStore } from "@/lib/store";
import type { Design, EngineResult, PlotInput } from "@/lib/types";

export type OkResult = Extract<EngineResult, { ok: true }>;

export interface Feasibility {
  input: PlotInput | null;
  result: EngineResult | null;
  /** Last result that computed without a validation error, kept to show dimmed. */
  lastGood: OkResult | null;
  /** Result with every rule on, only when the user switched some off. */
  fullRules: OkResult | null;
  selectedDesign: Design | null;
}

const Ctx = createContext<Feasibility | null>(null);

function run(input: PlotInput): EngineResult | null {
  try {
    return computeFeasibility(input);
  } catch (err) {
    console.error("Engine failed", err);
    return null;
  }
}

/** Runs the engine once per input change and shares the result with every panel and the map. */
export function FeasibilityProvider({ children }: { children: React.ReactNode }) {
  const ring = useStore((s) => s.ring);
  const roads = useStore((s) => s.roads);
  const buildingType = useStore((s) => s.buildingType);
  const disabledRules = useStore((s) => s.disabledRules);
  const assumptions = useStore((s) => s.assumptions);
  const selectedDesignId = useStore((s) => s.selectedDesignId);

  const computed = useMemo(() => {
    if (ring.length < 3) return { input: null, result: null, fullRules: null };
    const onRing = roads.filter((r) => r.edgeIndex >= 0 && r.edgeIndex < ring.length);
    const input: PlotInput = { ring, roads: completeRoads(onRing), buildingType, disabledRules, assumptions };
    const result = run(input);
    let fullRules: OkResult | null = null;
    if (disabledRules.length > 0) {
      const full = run({ ...input, disabledRules: [] });
      if (full?.ok) fullRules = full;
    }
    return { input, result, fullRules };
  }, [ring, roads, buildingType, disabledRules, assumptions]);

  // Keep the last valid result so an invalid edit can show it dimmed.
  const [lastGood, setLastGood] = useState<OkResult | null>(null);
  const nextGood = computed.input === null ? null : computed.result?.ok ? computed.result : lastGood;
  if (nextGood !== lastGood) setLastGood(nextGood);

  const value = useMemo<Feasibility>(() => {
    const { result } = computed;
    let selectedDesign: Design | null = null;
    if (result?.ok) {
      const all = [...result.designs, result.reference];
      selectedDesign = all.find((d) => d.id === selectedDesignId) ?? result.designs[0] ?? null;
    }
    return { ...computed, lastGood: nextGood, selectedDesign };
  }, [computed, nextGood, selectedDesignId]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useFeasibility(): Feasibility {
  const v = useContext(Ctx);
  if (!v) throw new Error("useFeasibility needs FeasibilityProvider");
  return v;
}
