"use client";

import { useStore } from "@/lib/store";
import { useFeasibility } from "../use-feasibility";

export function ResultsPanel() {
  const { result, selectedDesign } = useFeasibility();
  const selectDesign = useStore((s) => s.selectDesign);
  if (!result?.ok) return null;
  const all = [...result.designs, result.reference];
  return (
    <aside className="w-full shrink-0 overflow-y-auto border-t bg-background/80 p-5 min-[1280px]:w-[400px] min-[1280px]:border-t-0 min-[1280px]:border-l">
      <h2 className="mb-2 text-sm font-semibold">Designs</h2>
      <ul className="space-y-2">
        {all.map((d) => (
          <li key={d.id}>
            <button
              type="button"
              onClick={() => selectDesign(d.id)}
              aria-pressed={selectedDesign?.id === d.id}
              className={`w-full rounded-2xl border p-3 text-left transition-colors ${selectedDesign?.id === d.id ? "border-primary bg-accent" : "bg-card hover:bg-muted"}`}
            >
              <p className="font-medium">{d.name}</p>
              <p className="text-xs text-muted-foreground">
                {d.floors.length} floors, {Math.round(d.heightM)} m, {d.totalFloorAreaSqm.toLocaleString("en-US")} sqm
              </p>
            </button>
          </li>
        ))}
      </ul>
    </aside>
  );
}
