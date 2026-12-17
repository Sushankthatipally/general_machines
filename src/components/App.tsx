"use client";

import dynamic from "next/dynamic";
import { useCallback, useState } from "react";
import { FeasibilityProvider } from "./use-feasibility";
import { BuildingTooltip, CameraControls, DrawToolbar, EditHint, Legend } from "./map/MapOverlay";
import type { HoverInfo } from "./map/PlotMap";
import { InputsPanel } from "./panels/InputsPanel";
import { ResultsPanel } from "./panels/ResultsPanel";

const PlotMap = dynamic(() => import("./map/PlotMap"), {
  ssr: false,
  loading: () => <div className="absolute inset-0 animate-pulse bg-muted" aria-label="Loading map" />,
});

export function App() {
  const [hover, setHover] = useState<HoverInfo | null>(null);
  const onHover = useCallback((h: HoverInfo | null) => setHover(h), []);

  return (
    <FeasibilityProvider>
      <div className="flex min-h-full flex-col min-[1280px]:h-full min-[1280px]:flex-row">
        <InputsPanel />
        <main className="relative h-[70vh] min-w-0 flex-1 overflow-hidden min-[1280px]:h-full">
          <PlotMap onHover={onHover} />
          <BuildingTooltip hover={hover} />
          <div className="pointer-events-none absolute inset-x-0 top-3 z-10 flex flex-col items-center gap-2 px-3">
            <DrawToolbar />
            <EditHint />
          </div>
          <div className="pointer-events-none absolute bottom-8 left-3 z-10">
            <Legend />
          </div>
          <div className="pointer-events-none absolute bottom-8 right-3 z-10">
            <CameraControls />
          </div>
        </main>
        <ResultsPanel />
      </div>
    </FeasibilityProvider>
  );
}
