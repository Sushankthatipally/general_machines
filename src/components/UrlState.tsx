"use client";

import { useEffect, useRef } from "react";
import { completeRoads, useStore } from "@/lib/store";
import { decodeInput, encodeInput } from "@/lib/share";
import type { DesignId } from "@/lib/types";
import type { MapView } from "@/lib/store";

const DESIGNS: DesignId[] = ["tower-podium", "slab", "envelope-reference"];
const VIEWS: MapView[] = ["map", "dark", "satellite"];

/**
 * Keeps the plot in the address bar (?p=...), so a reload or a shared link brings it back.
 * Also keeps the selected design (?d=), hidden layers (?hide=envelope,neighbours), the transit
 * overlay (?transit=1) and a chosen map view (?view=map|dark|satellite).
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
      s.setRoads(
        input.roads
          .filter((r) => r.edgeIndex >= 0 && r.edgeIndex < input.ring.length)
          .map((r) => ({ ...r, widthM: r.widthM > 0 ? r.widthM : null })),
      );
    }
    // ?ar=<design> comes from an AR QR code: select that design so its AR viewer opens. The AR button removes ?ar itself.
    const d = (q.get("ar") ?? q.get("d")) as DesignId | null;
    if (d && DESIGNS.includes(d)) s.selectDesign(d);
    const hide = (q.get("hide") ?? "").split(",");
    if (hide.includes("envelope")) s.setLayer("envelope", false);
    if (hide.includes("neighbours")) s.setLayer("neighbours", false);
    if (q.get("transit") === "1") s.setLayer("transit", true);
    const view = q.get("view") as MapView | null;
    if (view && VIEWS.includes(view)) s.setMapView(view);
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
        if (s.layers.transit) q.set("transit", "1");
        else q.delete("transit");
        if (s.mapView !== "auto") q.set("view", s.mapView);
        else q.delete("view");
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
