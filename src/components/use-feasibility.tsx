"use client";

import { createContext, useContext, useDeferredValue, useMemo, useState } from "react";
import { computeFeasibility } from "@/lib/engine";
import { completeRoads, useStore } from "@/lib/store";
import type { Design, EngineResult, LngLat, PlotInput } from "@/lib/types";

export type OkResult = Extract<EngineResult, { ok: true }>;

export interface Feasibility {
  /** The plot the result belongs to. It trails the live ring while a corner is dragged. */
  ring: LngLat[];
  input: PlotInput | null;
  result: EngineResult | null;
  /** Last result that computed without a validation error, kept to show dimmed. */
  lastGood: OkResult | null;
  /** Result with every rule on, only when the user switched some off. */
  fullRules: OkResult | null;
  selectedDesign: Design | null;
}

const Ctx = createContext<Feasibility | null>(null);
/** The result as it is right now, also while a corner is dragged: only the map reads it. */
const LiveCtx = createContext<Feasibility | null>(null);

function run(input: PlotInput): EngineResult | null {
  try {
    return computeFeasibility(input);
  } catch (err) {
    console.error("Engine failed", err);
    return null;
  }
}

/**
 * Runs the engine once per input change and shares the result with every panel and the map.
 * The inputs are deferred: React renders the engine and the panels at low priority and drops a render
 * that a newer input overtakes, so dragging a corner stays smooth and the result lands when it can.
 */
export function FeasibilityProvider({ children }: { children: React.ReactNode }) {
  const liveRing = useStore((s) => s.ring);
  const liveRoads = useStore((s) => s.roads);
  const liveType = useStore((s) => s.buildingType);
  const liveDisabled = useStore((s) => s.disabledRules);
  const liveAssumptions = useStore((s) => s.assumptions);
  const selectedDesignId = useStore((s) => s.selectedDesignId);
  const live = useMemo(
    () => ({ ring: liveRing, roads: liveRoads, buildingType: liveType, disabledRules: liveDisabled, assumptions: liveAssumptions }),
    [liveRing, liveRoads, liveType, liveDisabled, liveAssumptions],
  );
  const { ring, roads, buildingType, disabledRules, assumptions } = useDeferredValue(live);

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
    return { ...computed, ring, lastGood: nextGood, selectedDesign };
  }, [computed, ring, nextGood, selectedDesignId]);

  // While a corner is dragged the panels keep the last result and update once on release: re-rendering
  // every panel on each move is most of the cost of a drag. The map reads the live result.
  const dragging = useStore((s) => s.draggingCorner);
  const [held, setHeld] = useState(value);
  if (!dragging && held !== value) setHeld(value);

  return (
    <LiveCtx.Provider value={value}>
      <Ctx.Provider value={dragging ? held : value}>{children}</Ctx.Provider>
    </LiveCtx.Provider>
  );
}

/** The live result, for the map: it follows a corner while it is dragged. */
export function useLiveFeasibility(): Feasibility {
  const v = useContext(LiveCtx);
  if (!v) throw new Error("useLiveFeasibility needs FeasibilityProvider");
  return v;
}

/** The result for the panels: held at the last one while a corner is dragged. */
export function useFeasibility(): Feasibility {
  const v = useContext(Ctx);
  if (!v) throw new Error("useFeasibility needs FeasibilityProvider");
  return v;
}
