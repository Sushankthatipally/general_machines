"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Eye, EyeOff, Globe, Loader2, RotateCcw, Sparkles } from "lucide-react";
import { googleMapsKey } from "@/lib/earth/key";
import { formatDistance } from "@/lib/ar/geo";
import { StreetViewError, createSession, findPano, loadPanorama, panoMetadata } from "@/lib/street/api";
import {
  designPosition,
  fitAspect,
  formatPanoDate,
  headingToPlot,
  initialView,
  keyWorksOn,
  plotOffset,
  stepLinks,
  type PanoLink,
  type PanoMeta,
} from "@/lib/street/pano";
import { StreetScene, buildStreetDesign, type View } from "@/lib/street/scene";
import { composeStreetCapture, type StreetCapture } from "@/lib/render/capture";
import type { BuildingTypeId, Design, LngLat, RoadEdge } from "@/lib/types";
import { roadEdgeOf } from "@/lib/ar/model";

interface Props {
  ring: LngLat[];
  roads: RoadEdge[];
  design: Design;
  buildingType: BuildingTypeId;
  /** Opens the Real city 3D view instead (when there is no Street View here). */
  onOpenCity: () => void;
  /** Set while a panorama is on screen: reads the view as it is now, for an AI render. */
  captureRef?: React.RefObject<(() => StreetCapture & { credit: string }) | null>;
  /** Shows a "Make it real (AI)" button that calls this. */
  onMakeReal?: () => void;
}

type Status =
  | { kind: "finding" }
  | { kind: "ready" }
  | { kind: "none" }
  | { kind: "no-road" }
  | { kind: "error"; refused: boolean };

interface CachedPano {
  meta: PanoMeta;
  canvas: HTMLCanvasElement;
  loading: Promise<void>;
}

const btn =
  "inline-flex h-9 items-center gap-1.5 rounded-full bg-black/55 px-3 text-sm font-medium text-white backdrop-blur-sm transition-colors hover:bg-black/70 focus-visible:outline-2 focus-visible:outline-white disabled:pointer-events-none disabled:opacity-40";

/**
 * Google Street View from the road in front of the plot, with the design drawn in at its
 * real place and size. One Street View session per open; panoramas are kept in memory only
 * while this view is open.
 */
export function StreetView({ ring: ringProp, roads: roadsProp, design, buildingType, onOpenCity, captureRef, onMakeReal }: Props) {
  const apiKey = googleMapsKey();
  // Off the hosts the key allows, Google refuses every call, so make none and say so calmly.
  const [allowedHost] = useState(() => keyWorksOn(window.location.host));
  const hostRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<StreetScene | null>(null);
  const sessionRef = useRef<Promise<string> | null>(null);
  const cacheRef = useRef(new Map<string, CachedPano>());
  const [status, setStatus] = useState<Status>({ kind: "finding" });
  const [pano, setPano] = useState<PanoMeta | null>(null);
  const [tilesLoading, setTilesLoading] = useState(false);
  const [showDesign, setShowDesign] = useState(true);
  const [moved, setMoved] = useState(false);
  const [stepping, setStepping] = useState(false);
  const homeRef = useRef<View | null>(null);
  const [attempt, setAttempt] = useState(0);

  // Compared by value, so a re-render with an equal plot does not look up Street View again.
  const ringKey = JSON.stringify(ringProp);
  const roadsKey = JSON.stringify(roadsProp);
  const ring = useMemo(() => JSON.parse(ringKey) as LngLat[], [ringKey]);
  const roads = useMemo(() => JSON.parse(roadsKey) as RoadEdge[], [roadsKey]);

  // The three.js viewer lives as long as this component.
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const scene = new StreetScene(host);
    scene.onUserMove = () => setMoved(true);
    sceneRef.current = scene;
    return () => {
      sceneRef.current = null;
      scene.dispose();
    };
  }, []);

  const session = useCallback(() => {
    if (!apiKey) return Promise.reject(new StreetViewError("refused"));
    if (!sessionRef.current) {
      const created = createSession(apiKey);
      // A failed session is not kept, so Try again makes a new one.
      created.catch(() => (sessionRef.current = null));
      sessionRef.current = created;
    }
    return sessionRef.current;
  }, [apiKey]);

  /** Shows a panorama: aims at the plot, places the design and fills in the photo. */
  const show = useCallback(
    async (meta: PanoMeta, signal: AbortSignal) => {
      const scene = sceneRef.current;
      if (!scene || !apiKey) return;
      const at: LngLat = [meta.lng, meta.lat];
      const offset = plotOffset(at, ring);
      const { pitchDeg, fovDeg } = initialView(Math.hypot(offset.east, offset.north), design.heightM);
      const home: View = { heading: headingToPlot(at, ring), pitch: pitchDeg, fov: fitAspect(fovDeg, scene.aspect()) };
      homeRef.current = home;
      scene.setView(home);
      setMoved(false);
      setPano(meta);
      setStatus({ kind: "ready" });

      let cached = cacheRef.current.get(meta.panoId);
      if (!cached) {
        const canvas = document.createElement("canvas");
        const s = await session();
        const loading = loadPanorama(s, apiKey, meta, home.heading, canvas, () => sceneRef.current?.panoramaUpdated(), signal);
        cached = { meta, canvas, loading };
        cacheRef.current.set(meta.panoId, cached);
        loading.catch(() => cacheRef.current.delete(meta.panoId));
      }
      scene.setPanorama(cached.canvas, meta.heading);
      setTilesLoading(true);
      try {
        await cached.loading;
      } catch (e) {
        if (!signal.aborted) setStatus({ kind: "error", refused: e instanceof StreetViewError && e.kind === "refused" });
      } finally {
        if (!signal.aborted) setTilesLoading(false);
      }
    },
    [apiKey, design.heightM, ring, session],
  );

  // Find the panorama in front of the plot whenever the plot or its roads change.
  const abortRef = useRef<AbortController | null>(null);
  useEffect(() => {
    if (!apiKey || !allowedHost) return;
    const ac = new AbortController();
    abortRef.current = ac;
    void (async () => {
      if (!roads.length) {
        setStatus({ kind: "no-road" });
        return;
      }
      setStatus({ kind: "finding" });
      try {
        const s = await session();
        const meta = await findPano(s, apiKey, ring, roads, ac.signal);
        if (ac.signal.aborted) return;
        if (!meta) {
          setStatus({ kind: "none" });
          return;
        }
        await show(meta, ac.signal);
      } catch (e) {
        if (!ac.signal.aborted) setStatus({ kind: "error", refused: e instanceof StreetViewError && e.kind === "refused" });
      }
    })();
    return () => ac.abort();
    // show is left out on purpose: a new design height must not look up Street View again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apiKey, allowedHost, ring, roads, session, attempt]);

  // Place the design for the current panorama.
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene || !pano) return;
    scene.setDesign(
      buildStreetDesign(design, buildingType, ring, roadEdgeOf(ring, roads)),
      designPosition(plotOffset([pano.lng, pano.lat], ring)),
    );
  }, [design, buildingType, ring, roads, pano]);

  useEffect(() => sceneRef.current?.setDesignVisible(showDesign), [showDesign, pano]);


  const steps = pano ? stepLinks(pano.links, headingToPlot([pano.lng, pano.lat], ring)) : { left: null, right: null };
  const offset = pano ? plotOffset([pano.lng, pano.lat], ring) : null;
  const distance = offset ? Math.hypot(offset.east, offset.north) : 0;
  const roadName = pano?.links.find((l) => l.text)?.text;
  const date = formatPanoDate(pano?.date);

  // Readable once the photo has loaded; throws when the building is off screen. The credit goes with the image.
  const canCapture = status.kind === "ready" && !tilesLoading;
  const credit = ["Google Maps", pano?.copyright, date && `image ${date}`].filter(Boolean).join(", ");
  useEffect(() => {
    if (!captureRef) return;
    captureRef.current = canCapture
      ? () => {
          const frames = sceneRef.current?.captureFrames();
          if (!frames) throw new Error("not-ready");
          return { ...composeStreetCapture(frames.photo, frames.mask), credit };
        }
      : null;
    return () => {
      captureRef.current = null;
    };
  }, [captureRef, canCapture, credit]);

  const step = async (link: PanoLink | null) => {
    const ac = abortRef.current;
    if (!link || !apiKey || !ac) return;
    setStepping(true);
    try {
      const meta = cacheRef.current.get(link.panoId)?.meta ?? (await panoMetadata(await session(), apiKey, link.panoId, ac.signal));
      await show(meta, ac.signal);
    } catch (e) {
      if (!ac.signal.aborted) setStatus({ kind: "error", refused: e instanceof StreetViewError && e.kind === "refused" });
    } finally {
      setStepping(false);
    }
  };

  const reset = () => {
    if (homeRef.current) sceneRef.current?.setView(homeRef.current);
    setMoved(false);
  };

  return (
    <div className="relative h-[min(68dvh,560px)] w-full overflow-hidden bg-neutral-900 text-white">
      <div ref={hostRef} className="absolute inset-0" />

      {status.kind === "ready" && pano && (
        <>
          <div className="pointer-events-none absolute inset-x-0 top-0 flex flex-wrap items-start justify-between gap-2 p-3">
            <p className="rounded-full bg-black/55 px-3 py-1 text-xs backdrop-blur-sm">
              {roadName ? `From ${roadName}, ` : "From the road, "}
              {formatDistance(distance)} to the plot centre
            </p>
            <div className="pointer-events-auto flex gap-2">
              <button type="button" className={btn} aria-pressed={showDesign} onClick={() => setShowDesign((v) => !v)}>
                {showDesign ? <Eye className="size-4" aria-hidden="true" /> : <EyeOff className="size-4" aria-hidden="true" />}
                Show design
              </button>
              <button type="button" className={btn} onClick={reset} disabled={!moved}>
                <RotateCcw className="size-4" aria-hidden="true" />
                <span className="max-sm:sr-only">Reset view</span>
              </button>
              {onMakeReal && (
                <button type="button" className={`${btn} bg-primary/90 hover:bg-primary`} onClick={onMakeReal} disabled={!canCapture}>
                  <Sparkles className="size-4" aria-hidden="true" />
                  Make it real (AI)
                </button>
              )}
            </div>
          </div>

          {(steps.left || steps.right) && (
            <div className="absolute inset-x-0 bottom-12 flex justify-center">
              <div className="flex items-center gap-1 rounded-full bg-black/55 p-1 backdrop-blur-sm">
                <button
                  type="button"
                  className="grid size-8 place-items-center rounded-full hover:bg-white/15 disabled:opacity-40"
                  aria-label="Move along the road to the left"
                  disabled={!steps.left || stepping}
                  onClick={() => void step(steps.left)}
                >
                  <ChevronLeft className="size-5" aria-hidden="true" />
                </button>
                <span className="px-1 text-xs">Move along the road</span>
                <button
                  type="button"
                  className="grid size-8 place-items-center rounded-full hover:bg-white/15 disabled:opacity-40"
                  aria-label="Move along the road to the right"
                  disabled={!steps.right || stepping}
                  onClick={() => void step(steps.right)}
                >
                  <ChevronRight className="size-5" aria-hidden="true" />
                </button>
              </div>
            </div>
          )}

          {(tilesLoading || stepping) && (
            <p role="status" className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-black/55 px-3 py-1 text-xs">
              <Loader2 className="mr-1.5 inline size-3.5 motion-safe:animate-spin" aria-hidden="true" />
              Loading Street View
            </p>
          )}

          {/* Google's credit, the image date and the report link: always on screen with the photo. */}
          <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-end justify-between gap-2 p-2 text-[11px] leading-tight">
            <p className="rounded bg-black/55 px-2 py-1">
              <span aria-label="Google Maps" className="mr-1.5 font-semibold">
                Google Maps
              </span>
              {pano.copyright && <span className="mr-1.5">{pano.copyright}</span>}
              {date && <span>Image {date}</span>}
            </p>
            {pano.reportProblemLink && (
              <a
                href={pano.reportProblemLink}
                target="_blank"
                rel="noreferrer"
                className="pointer-events-auto shrink-0 rounded bg-black/55 px-2 py-1 underline-offset-2 hover:underline"
              >
                Report a problem
              </a>
            )}
          </div>
        </>
      )}

      {!apiKey ? (
        <Notice title="Street View needs a Google Maps key">
          This view shows Google Street View from the road with your design drawn in. It turns on once the site has a
          Google Maps key.
        </Notice>
      ) : !allowedHost || (status.kind === "error" && status.refused) ? (
        <Notice title="Street View is not available here right now" action={<CityButton onClick={onOpenCity} />}>
          You can still see the design among the real buildings in Real city 3D.
        </Notice>
      ) : status.kind === "finding" ? (
        <Notice title="Finding the nearest Street View">
          <Loader2 className="mx-auto size-5 motion-safe:animate-spin" aria-hidden="true" />
        </Notice>
      ) : status.kind === "no-road" ? (
        <Notice title="Mark the road edge first">
          Street View is taken from the road in front of the plot. Mark which plot edge faces the road, then open this
          view again.
        </Notice>
      ) : status.kind === "none" ? (
        <Notice title="No Street View within 50 m of this road" action={<CityButton onClick={onOpenCity} />}>
          Google has no street photos close to this plot&apos;s road. You can still see the design among the real
          buildings in Real city 3D.
        </Notice>
      ) : status.kind === "error" ? (
        <Notice
          title="Street View did not load"
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <button type="button" className={btn} onClick={() => setAttempt((a) => a + 1)}>
                Try again
              </button>
              <CityButton onClick={onOpenCity} />
            </div>
          }
        >
          Check the connection and try again, or see the design in Real city 3D.
        </Notice>
      ) : null}
    </div>
  );
}

function CityButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" className={btn} onClick={onClick}>
      <Globe className="size-4" aria-hidden="true" />
      Try Real city 3D
    </button>
  );
}

function Notice({ title, children, action }: { title: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div role="status" className="absolute inset-0 grid place-items-center bg-neutral-900 p-6 text-center">
      <div className="max-w-sm space-y-2">
        <p className="text-sm font-semibold">{title}</p>
        <div className="text-sm text-white/75">{children}</div>
        {action && <div className="pt-2">{action}</div>}
      </div>
    </div>
  );
}
