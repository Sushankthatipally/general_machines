"use client";

import dynamic from "next/dynamic";
import { useCallback, useState } from "react";
import { FeasibilityProvider } from "./use-feasibility";
import { UrlState } from "./UrlState";
import { ErrorBoundary } from "./ErrorBoundary";
import { useStore } from "@/lib/store";
import { ChatDock } from "./chat/ChatDock";
import { BuildingTooltip, CameraControls, DrawToolbar, EditHint, LayersButton, PinButton } from "./map/MapOverlay";
import { MOBILE_QUERY, useMedia } from "./use-media";
import { MobileSheet, SHEET_PEEK_PX } from "./MobileSheet";
import type { HoverInfo } from "./map/PlotMap";
import { InputsPanel } from "./panels/InputsPanel";
import { TypeAdvisor } from "./panels/TypePicker";
import { ResultsPanel } from "./panels/ResultsPanel";

/** The chat assistant is off unless NEXT_PUBLIC_CHAT is "1". */
const CHAT_ENABLED = process.env.NEXT_PUBLIC_CHAT === "1";

const PhotorealView = dynamic(() => import("./earth/PhotorealView").then((m) => m.PhotorealView), { ssr: false });

const PlotMap = dynamic(() => import("./map/PlotMap"), {
  ssr: false,
  loading: () => <div className="absolute inset-0 animate-pulse bg-muted" aria-label="Loading map" />,
});

export function App() {
  const [hover, setHover] = useState<HoverInfo | null>(null);
  const onHover = useCallback((h: HoverInfo | null) => setHover(h), []);
  const mobile = useMedia(MOBILE_QUERY);
  const photoreal = useStore((s) => s.photoreal);
  const setPhotoreal = useStore((s) => s.setPhotoreal);
  const closePhotoreal = useCallback(() => setPhotoreal(false), [setPhotoreal]);

  return (
    <ErrorBoundary>
      <FeasibilityProvider>
        <UrlState />
        <TypeAdvisor />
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
            {/* Real city 3D opens inside the map area; the map-only controls step aside while it is open. */}
            {photoreal && <PhotorealView onClose={closePhotoreal} />}
            {!photoreal && (
              <>
                <BuildingTooltip hover={hover} />
                <div className="pointer-events-none absolute inset-x-0 top-3 z-10 flex flex-col items-center gap-2 px-3">
                  <DrawToolbar />
                  <EditHint />
                </div>
              </>
            )}
            {/* On phones the bottom corners hold the chat button and zoom, so the pin button sits top right, under the toolbar. */}
            {mobile && !photoreal && (
              <div className="pointer-events-none absolute top-[70px] right-3 z-10">
                <PinButton />
              </div>
            )}
            {mobile ? (
              <div className="pointer-events-none absolute left-3 z-30 flex items-end gap-2" style={{ bottom: `${SHEET_PEEK_PX + (photoreal ? 56 : 12)}px` }}>
                <LayersButton />
                {!photoreal && <CameraControls />}
              </div>
            ) : (
              <>
                <div className="pointer-events-none absolute bottom-14 left-3 z-30 flex items-center gap-2">
                  <LayersButton withViews />
                  {!photoreal && <PinButton />}
                </div>
                {!photoreal && (
                  <div className="pointer-events-none absolute right-3 bottom-14 z-10">
                    <CameraControls />
                  </div>
                )}
              </>
            )}
          </main>
          {!mobile && <ResultsPanel />}
          {mobile && <MobileSheet />}
        </div>
        {/* The chat assistant places itself at the bottom right. */}
        {CHAT_ENABLED && <ChatDock />}
      </FeasibilityProvider>
    </ErrorBoundary>
  );
}
