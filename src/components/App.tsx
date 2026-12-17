"use client";

import dynamic from "next/dynamic";
import { useCallback, useState } from "react";
import { FeasibilityProvider } from "./use-feasibility";
import { UrlState } from "./UrlState";
import { BuildingTooltip, CameraControls, DrawToolbar, EditHint, LayersButton, Legend } from "./map/MapOverlay";
import { MOBILE_QUERY, useMedia } from "./use-media";
import { MobileSheet, SHEET_PEEK_PX } from "./MobileSheet";
import type { HoverInfo } from "./map/PlotMap";
import { InputsPanel } from "./panels/InputsPanel";
import { ResultsPanel } from "./panels/ResultsPanel";

/** The chat assistant is off unless NEXT_PUBLIC_CHAT is "1". */
const CHAT_ENABLED = process.env.NEXT_PUBLIC_CHAT === "1";

const PlotMap = dynamic(() => import("./map/PlotMap"), {
  ssr: false,
  loading: () => <div className="absolute inset-0 animate-pulse bg-muted" aria-label="Loading map" />,
});

export function App() {
  const [hover, setHover] = useState<HoverInfo | null>(null);
  const onHover = useCallback((h: HoverInfo | null) => setHover(h), []);
  const mobile = useMedia(MOBILE_QUERY);

  return (
    <FeasibilityProvider>
      <UrlState />
      <div className="flex min-h-full flex-col min-[1280px]:h-full min-[1280px]:flex-row">
        {!mobile && <InputsPanel />}
        <main
          className={
            mobile
              ? "fixed inset-0 overflow-hidden"
              : "relative order-first h-[70vh] min-h-[420px] min-w-0 shrink-0 overflow-hidden min-[1280px]:order-none min-[1280px]:h-full min-[1280px]:flex-1 min-[1280px]:shrink"
          }
          style={{ "--map-bottom-inset": mobile ? `${SHEET_PEEK_PX}px` : "0px" } as React.CSSProperties}
          data-mobile={mobile ? "" : undefined}
        >
          <PlotMap onHover={onHover} />
          <BuildingTooltip hover={hover} />
          <div className="pointer-events-none absolute inset-x-0 top-3 z-10 flex flex-col items-center gap-2 px-3">
            <DrawToolbar />
            <EditHint />
          </div>
          {mobile ? (
            <div className="pointer-events-none absolute left-3 z-10 flex items-end gap-2" style={{ bottom: `${SHEET_PEEK_PX + 12}px` }}>
              <LayersButton />
              <CameraControls />
            </div>
          ) : (
            <>
              <div className="pointer-events-none absolute bottom-14 left-3 z-10">
                <Legend />
              </div>
              <div className="pointer-events-none absolute right-3 bottom-14 z-10">
                <CameraControls />
              </div>
            </>
          )}
        </main>
        {!mobile && <ResultsPanel />}
        {mobile && <MobileSheet />}
      </div>
      {CHAT_ENABLED && (
        // Mount point for the chat panel: bottom right, above the map and the results panel.
        <div id="chat-slot" className="pointer-events-none fixed right-4 bottom-4 z-40 flex flex-col items-end gap-2 [&>*]:pointer-events-auto" />
      )}
    </FeasibilityProvider>
  );
}
