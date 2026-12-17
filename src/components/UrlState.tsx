"use client";

import { useEffect, useRef } from "react";
import { completeRoads, useStore } from "@/lib/store";
import { decodeInput, encodeInput } from "@/lib/share";
import type { DesignId } from "@/lib/types";

const DESIGNS: DesignId[] = ["tower-podium", "slab", "envelope-reference"];

/**
 * Keeps the plot in the address bar (?p=...), so a reload or a shared link brings it back.
 * Also keeps the selected design (?d=) and hidden layers (?hide=envelope,neighbours).
 */
export function UrlState() {
  const restored = useRef(false);

  // Restore once on load.
  useEffect(() => {
    if (restored.current) return;
    restored.current = true;
    const q = new URLSearchParams(window.location.search);
    const input = decodeInput(q.get("p") ?? "");
    const s = useStore.getState();
    if (input) {
      s.applyInputs(input);
      // A road saved without a width comes back as "needs a width", not as 0 m.
      s.setRoads(input.roads.map((r) => ({ ...r, widthM: r.widthM > 0 ? r.widthM : null })));
    }
    const d = q.get("d") as DesignId | null;
    if (d && DESIGNS.includes(d)) s.selectDesign(d);
    const hide = (q.get("hide") ?? "").split(",");
    if (hide.includes("envelope")) s.setLayer("envelope", false);
    if (hide.includes("neighbours")) s.setLayer("neighbours", false);
  }, []);

  // Write back on change, debounced.
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | undefined;
    const unsub = useStore.subscribe((s) => {
      clearTimeout(t);
      t = setTimeout(() => {
        const q = new URLSearchParams(window.location.search);
        if (s.ring.length >= 3) {
          // Roads still waiting for a width are kept as 0 m so the edge choice survives.
          const roads = [
            ...completeRoads(s.roads),
            ...s.roads.filter((r) => r.widthM === null || r.widthM <= 0).map((r) => ({ ...r, widthM: 0 })),
          ].sort((a, b) => a.edgeIndex - b.edgeIndex);
          q.set("p", encodeInput({ ring: s.ring, roads, buildingType: s.buildingType, disabledRules: s.disabledRules, assumptions: s.assumptions }));
        } else {
          q.delete("p");
        }
        if (s.selectedDesignId) q.set("d", s.selectedDesignId);
        else q.delete("d");
        const hidden = (["envelope", "neighbours"] as const).filter((k) => !s.layers[k]);
        if (hidden.length) q.set("hide", hidden.join(","));
        else q.delete("hide");
        const qs = q.toString();
        const url = `${window.location.pathname}${qs ? `?${qs}` : ""}${window.location.hash}`;
        if (url !== `${window.location.pathname}${window.location.search}${window.location.hash}`) {
          window.history.replaceState(window.history.state, "", url);
        }
      }, 400);
    });
    return () => {
      clearTimeout(t);
      unsub();
    };
  }, []);

  return null;
}
