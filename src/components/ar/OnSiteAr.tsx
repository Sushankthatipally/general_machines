"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ArrowLeft, ArrowUp, Camera, Compass, LocateFixed, RotateCcw } from "lucide-react";
import * as THREE from "three";
import { buildArScene, REAL_SCALE } from "@/lib/ar/model";
import {
  bearingDeg,
  cameraFovDeg,
  compassAlpha,
  compassPoint,
  deviceQuaternion,
  distanceM,
  EYE_HEIGHT_M,
  formatDistance,
  modelPosition,
  NEAR_M,
  offsetMetres,
  siteHint,
  type Offset,
  type OrientationReading,
} from "@/lib/ar/geo";
import { makeFrame } from "@/lib/geometry/frame";
import type { Design, Envelope, LngLat } from "@/lib/types";

interface Props {
  design: Design;
  plotRing: LngLat[];
  /** Drawn see-through around the building when given. */
  envelope?: Envelope;
  onClose: () => void;
}

interface Fix {
  at: LngLat;
  accuracyM: number;
}

type Phase = "intro" | "starting" | "running";

/** Typical phone main camera, across the long side of the image. */
const CAMERA_LONG_FOV_DEG = 67;
/** With no compass reading in this long, tell the user the phone has none. */
const COMPASS_WAIT_MS = 3000;
/** How quickly the view follows the sensors (0..1 per frame). Lower is smoother. */
const FOLLOW = 0.25;
/** A drag must move this far before it picks turning or moving. */
const DRAG_LOCK_PX = 8;

const ZERO: Offset = { east: 0, north: 0 };

const TEST_STEPS = [
  "Stand near the plot, on the road in front or at a corner, with a clear view of it.",
  "Hold the phone upright with the camera facing the plot.",
  "Turn slowly in a full circle once so the compass settles.",
  "Pick a plot corner you know. Drag sideways and up or down until the building's corner sits on it.",
];

/** "See it on site": the design at its real spot, through the phone camera. */
export default function OnSiteAr({ design, plotRing, envelope, onClose }: Props) {
  const reduce = useReducedMotion();
  const [phase, setPhase] = useState<Phase>("intro");
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [locationError, setLocationError] = useState<string | null>(null);
  const [compassError, setCompassError] = useState<string | null>(null);
  const [fix, setFix] = useState<Fix | null>(null);
  const [nudged, setNudged] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const arrowRef = useRef<HTMLDivElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const readingRef = useRef<OrientationReading | null>(null);
  const fixRef = useRef<Fix | null>(null);
  const nudgeRef = useRef({ yawDeg: 0, offset: { ...ZERO } });
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);

  const plotOrigin = useMemo(() => makeFrame(plotRing).origin, [plotRing]);
  const toPlot = fix ? offsetMetres(fix.at, plotOrigin) : null;
  const hint = toPlot ? siteHint(toPlot) : null;

  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  }, []);
  useEffect(() => stopCamera, [stopCamera]);

  const start = useCallback(async () => {
    setCameraError(null);
    setLocationError(null);
    setCompassError(null);
    setPhase("starting");
    // iOS asks for motion access only from a tap, so this call comes first, before any await.
    const orientation =
      typeof DeviceOrientationEvent === "undefined"
        ? undefined
        : (DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<PermissionState> });
    const motionAccess =
      typeof orientation?.requestPermission === "function"
        ? orientation.requestPermission().catch(() => "denied" as const)
        : Promise.resolve("granted" as const);

    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      setCameraError("The camera only works on a secure (https) page.");
      setPhase("intro");
      return;
    }
    try {
      streamRef.current = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" } },
        audio: false,
      });
    } catch (e) {
      const name = e instanceof DOMException ? e.name : "";
      setCameraError(
        name === "NotAllowedError"
          ? "Camera access was blocked. Allow the camera for this site in your browser settings, then try again."
          : "No camera was found. Open this page on your phone, at the site.",
      );
      setPhase("intro");
      return;
    }
    if (!navigator.geolocation) setLocationError("This browser cannot share your location.");
    if ((await motionAccess) !== "granted") {
      setCompassError("Motion and compass access was blocked, so the building cannot follow the phone. Allow it and try again.");
    }
    setPhase("running");
  }, []);

  // Camera feed into the video element once it is on screen.
  useEffect(() => {
    if (phase !== "running" || !videoRef.current || !streamRef.current) return;
    const video = videoRef.current;
    video.srcObject = streamRef.current;
    void video.play().catch(() => undefined);
  }, [phase]);

  // Location.
  useEffect(() => {
    if (phase !== "running") return;
    if (!navigator.geolocation) return;
    const id = navigator.geolocation.watchPosition(
      (pos) => {
        const next = { at: [pos.coords.longitude, pos.coords.latitude] as LngLat, accuracyM: pos.coords.accuracy };
        fixRef.current = next;
        setFix(next);
        setLocationError(null);
      },
      (err) =>
        setLocationError(
          err.code === err.PERMISSION_DENIED
            ? "Location access was blocked. Allow location for this site, then try again."
            : "Still looking for your location. Step outside or near a window.",
        ),
      { enableHighAccuracy: true, maximumAge: 0, timeout: 20_000 },
    );
    return () => navigator.geolocation.clearWatch(id);
  }, [phase]);

  // Compass and tilt. Android sends absolute readings on their own event; iOS adds a compass heading.
  useEffect(() => {
    if (phase !== "running") return;
    let gotCompass = false;
    const onReading = (e: DeviceOrientationEvent) => {
      const reading: OrientationReading = {
        alpha: e.alpha,
        beta: e.beta,
        gamma: e.gamma,
        absolute: e.absolute,
        webkitCompassHeading: (e as DeviceOrientationEvent & { webkitCompassHeading?: number }).webkitCompassHeading,
      };
      // Prefer a reading that knows north over one that does not.
      if (compassAlpha(reading) === null && readingRef.current && compassAlpha(readingRef.current) !== null) return;
      readingRef.current = reading;
      if (!gotCompass && compassAlpha(reading) !== null) {
        gotCompass = true;
        setCompassError(null);
      }
    };
    window.addEventListener("deviceorientationabsolute", onReading as EventListener);
    window.addEventListener("deviceorientation", onReading);
    const timer = window.setTimeout(() => {
      if (!gotCompass) setCompassError("No compass reading yet. On-site AR needs a phone with a compass; drag sideways to line the building up by hand.");
    }, COMPASS_WAIT_MS);
    return () => {
      window.removeEventListener("deviceorientationabsolute", onReading as EventListener);
      window.removeEventListener("deviceorientation", onReading);
      window.clearTimeout(timer);
    };
  }, [phase]);

  // The three.js scene over the camera feed.
  useEffect(() => {
    if (phase !== "running" || !canvasRef.current) return;
    const canvas = canvasRef.current;
    const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setClearColor(0x000000, 0);
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(60, 1, 0.5, 5000);
    camera.position.set(0, EYE_HEIGHT_M, 0);
    cameraRef.current = camera;

    scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8a8a, 2));
    const sun = new THREE.DirectionalLight(0xffffff, 1.6);
    sun.position.set(-60, 120, 40);
    scene.add(sun);

    const model = buildArScene(design, plotRing, { scale: REAL_SCALE, envelope });
    const edgeMat = new THREE.LineBasicMaterial({ color: 0x3b3f8f });
    for (const child of [...model.children]) {
      if (child instanceof THREE.Mesh && child.name.startsWith("floor-")) {
        child.add(new THREE.LineSegments(new THREE.EdgesGeometry(child.geometry, 30), edgeMat));
      }
    }
    scene.add(model);

    const target = new THREE.Quaternion();
    const forward = new THREE.Vector3();
    let first = true;
    let size = { w: 0, h: 0, vw: 0, vh: 0 };
    let raf = 0;

    const frame = () => {
      raf = requestAnimationFrame(frame);
      const video = videoRef.current;
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      // Portrait phone video until the real size is known.
      const vw = video?.videoWidth || 720;
      const vh = video?.videoHeight || 1280;
      if (w !== size.w || h !== size.h || vw !== size.vw || vh !== size.vh) {
        size = { w, h, vw, vh };
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        camera.fov = cameraFovDeg(w, h, vw, vh, CAMERA_LONG_FOV_DEG);
        camera.updateProjectionMatrix();
      }

      const r = readingRef.current;
      const alpha = (r ? (compassAlpha(r) ?? r.alpha ?? 0) : 0) + nudgeRef.current.yawDeg;
      const screenDeg = screen.orientation?.angle ?? 0;
      deviceQuaternion(alpha, r?.beta ?? 90, r?.gamma ?? 0, screenDeg, target);
      if (first) camera.quaternion.copy(target);
      else camera.quaternion.slerp(target, FOLLOW);
      first = false;

      const at = fixRef.current;
      model.visible = Boolean(at);
      if (at) {
        const p = modelPosition(offsetMetres(at.at, plotOrigin), nudgeRef.current.offset);
        model.position.set(p.x, p.y, p.z);
        // Point the arrow at the plot, relative to where the camera looks.
        if (arrowRef.current) {
          camera.getWorldDirection(forward);
          const heading = (Math.atan2(forward.x, -forward.z) * 180) / Math.PI;
          const bearing = bearingDeg(offsetMetres(at.at, plotOrigin));
          arrowRef.current.style.transform = `rotate(${bearing - heading}deg)`;
        }
      }
      renderer.render(scene, camera);
    };
    frame();

    return () => {
      cancelAnimationFrame(raf);
      cameraRef.current = null;
      model.traverse((o) => {
        if (o instanceof THREE.Mesh || o instanceof THREE.LineSegments) {
          o.geometry.dispose();
          const mats = Array.isArray(o.material) ? o.material : [o.material];
          mats.forEach((m) => m.dispose());
        }
      });
      renderer.dispose();
    };
  }, [phase, design, plotRing, envelope, plotOrigin]);

  // Drag to line the building up: sideways turns it around you, up and down moves it away or closer.
  const drag = useRef<{ x: number; y: number; axis: "turn" | "move" | null } | null>(null);
  const onPointerDown = (e: React.PointerEvent) => {
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, axis: null };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    const camera = cameraRef.current;
    if (!d || !camera) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (!d.axis) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) < DRAG_LOCK_PX) return;
      d.axis = Math.abs(dx) > Math.abs(dy) ? "turn" : "move";
    }
    const el = e.currentTarget as HTMLElement;
    const nudge = nudgeRef.current;
    if (d.axis === "turn") {
      // Turning the camera left moves the building right, so the building follows the finger.
      const hFov = 2 * Math.atan(Math.tan((camera.fov * Math.PI) / 360) * camera.aspect) * (180 / Math.PI);
      nudge.yawDeg += (dx / el.clientWidth) * hFov;
    } else {
      const f = camera.getWorldDirection(new THREE.Vector3());
      const len = Math.hypot(f.x, f.z) || 1;
      const away = toPlot ? Math.min(0.5, Math.max(0.02, distanceM(toPlot) / 500)) : 0.1;
      const metres = -dy * away;
      nudge.offset = { east: nudge.offset.east + (f.x / len) * metres, north: nudge.offset.north - (f.z / len) * metres };
    }
    d.x = e.clientX;
    d.y = e.clientY;
    if (!nudged) setNudged(true);
  };
  const onPointerUp = () => {
    drag.current = null;
  };
  const resetNudge = () => {
    nudgeRef.current = { yawDeg: 0, offset: { ...ZERO } };
    setNudged(false);
  };

  const close = () => {
    stopCamera();
    onClose();
  };

  const notice = locationError ?? compassError;
  const near = toPlot && distanceM(toPlot) <= NEAR_M;

  return (
    <motion.div
      role="dialog"
      aria-modal="true"
      aria-label={`${design.name} on site`}
      className="fixed inset-0 z-[60] overflow-hidden bg-neutral-950 text-white"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: reduce ? 0 : 0.2 }}
    >
      {phase === "running" && (
        <>
          <video ref={videoRef} className="absolute inset-0 size-full object-cover" playsInline muted autoPlay />
          <canvas ref={canvasRef} className="absolute inset-0 size-full" aria-hidden="true" />
          <div
            className="absolute inset-0 touch-none"
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            aria-label="Drag sideways to turn the building, up or down to move it"
          />
        </>
      )}

      <div className="pointer-events-none absolute inset-0 flex flex-col justify-between px-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <header className="pointer-events-auto flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={close}
            className="inline-flex items-center gap-1.5 rounded-full bg-black/55 px-3 py-2 text-sm font-medium backdrop-blur-md"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            Back
          </button>
          {phase === "running" && (
            <p className="min-w-0 truncate rounded-full bg-black/55 px-3 py-2 text-xs backdrop-blur-md" aria-live="polite">
              {fix ? `${design.name}, GPS ±${Math.round(fix.accuracyM)} m` : "Finding your location…"}
            </p>
          )}
        </header>

        {phase === "running" ? (
          <div className="flex flex-col items-center gap-2">
            <AnimatePresence>
              {hint && toPlot && (
                <motion.div
                  key="hint"
                  className="flex items-center gap-3 rounded-2xl bg-black/65 px-4 py-3 backdrop-blur-md"
                  initial={reduce ? false : { y: 12, opacity: 0 }}
                  animate={{ y: 0, opacity: 1 }}
                  exit={reduce ? { opacity: 0 } : { y: 12, opacity: 0 }}
                >
                  <div ref={arrowRef} className="grid size-9 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground">
                    <ArrowUp className="size-5" aria-hidden="true" />
                  </div>
                  <p className="text-sm font-medium" aria-live="polite">
                    {hint}
                  </p>
                </motion.div>
              )}
            </AnimatePresence>
            {notice && (
              <p className="max-w-sm rounded-xl bg-amber-500/90 px-3 py-2 text-center text-xs font-medium text-black" role="status">
                {notice}
              </p>
            )}
            <div className="pointer-events-auto flex w-full max-w-sm items-center justify-between gap-2 rounded-2xl bg-black/55 px-3 py-2 text-xs backdrop-blur-md">
              <p>
                {near && toPlot
                  ? `Plot centre ${formatDistance(distanceM(toPlot))} ${compassPoint(bearingDeg(toPlot))}. Drag to line it up.`
                  : "Hold the phone upright. Drag sideways to turn, up or down to move."}
              </p>
              {nudged && (
                <button
                  type="button"
                  onClick={resetNudge}
                  className="inline-flex shrink-0 items-center gap-1 rounded-full bg-white/15 px-2.5 py-1 font-medium"
                >
                  <RotateCcw className="size-3.5" aria-hidden="true" />
                  Reset
                </button>
              )}
            </div>
          </div>
        ) : (
          <Intro design={design} starting={phase === "starting"} error={cameraError} onStart={start} onCancel={close} reduce={!!reduce} />
        )}
      </div>
    </motion.div>
  );
}

function Intro({
  design,
  starting,
  error,
  onStart,
  onCancel,
  reduce,
}: {
  design: Design;
  starting: boolean;
  error: string | null;
  onStart: () => void;
  onCancel: () => void;
  reduce: boolean;
}) {
  const steps = [
    { icon: Camera, title: "Camera", text: "shows the street, with the building drawn on top." },
    { icon: LocateFixed, title: "Location", text: "tells where you stand compared with the plot." },
    { icon: Compass, title: "Motion and compass", text: "tell which way the phone is pointing." },
  ];
  return (
    <motion.section
      className="pointer-events-auto mx-auto mb-auto mt-4 flex min-h-0 w-full max-w-md flex-col overflow-hidden rounded-3xl bg-white/[0.07] ring-1 ring-white/10 backdrop-blur-xl"
      initial={reduce ? false : { y: 16, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ duration: reduce ? 0 : 0.25, ease: "easeOut" }}
      aria-labelledby="onsite-h"
    >
      <div className="min-h-0 overflow-y-auto px-5 pt-5 pb-4">
        <h2 id="onsite-h" className="font-heading text-xl font-semibold">
          See it on site
        </h2>
        <p className="mt-1.5 text-sm text-white/75">
          Stand at the plot or close by and point your phone at it. {design.name} appears where it would stand, at full
          size ({Math.round(design.heightM)} m tall).
        </p>
        <p className="mt-4 text-xs font-semibold tracking-wide text-white/60 uppercase">Your phone will ask for</p>
        <ul className="mt-2 space-y-2.5">
          {steps.map(({ icon: Icon, title, text }) => (
            <li key={title} className="flex gap-3 text-sm">
              <span className="grid size-8 shrink-0 place-items-center rounded-full bg-white/10">
                <Icon className="size-4" aria-hidden="true" />
              </span>
              <span className="pt-1 text-white/80">
                <span className="font-medium text-white">{title}</span> {text}
              </span>
            </li>
          ))}
        </ul>
        <p className="mt-4 text-xs font-semibold tracking-wide text-white/60 uppercase">How to test on site</p>
        <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-sm text-white/80 marker:text-white/50">
          {TEST_STEPS.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
        <p className="mt-4 text-xs text-white/60">
          Nothing is recorded or sent. GPS is good to about 5 to 10 m and phone compasses drift, so expect to line the
          building up by hand.
        </p>
      </div>
      <div className="flex flex-col gap-3 border-t border-white/10 px-5 py-4">
        {error && (
          <p className="rounded-xl bg-red-500/20 px-3 py-2 text-sm text-red-100" role="alert">
            {error}
          </p>
        )}
        <div className="flex gap-2">
          <button
            type="button"
            onClick={onStart}
            disabled={starting}
            className="inline-flex flex-1 items-center justify-center gap-2 rounded-full bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground disabled:opacity-60"
          >
            <Camera className="size-4" aria-hidden="true" />
            {starting ? "Starting…" : error ? "Try again" : "Start camera"}
          </button>
          <button type="button" onClick={onCancel} className="rounded-full px-4 py-2.5 text-sm font-medium text-white/80 ring-1 ring-white/20">
            Cancel
          </button>
        </div>
      </div>
    </motion.section>
  );
}
