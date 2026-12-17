/**
 * The Photoreal 3D scene: Google Photorealistic 3D Tiles re-centred on the plot, with our
 * plot, design, envelope and labels drawn on top. Browser only. Create it, feed it the
 * overlay and labels, and call dispose() when the view closes.
 */
import * as THREE from "three";
import { EnvironmentControls, TilesRenderer } from "3d-tiles-renderer/three";
import {
  GLTFExtensionsPlugin,
  GoogleCloudAuthPlugin,
  ReorientationPlugin,
  TileCompressionPlugin,
  UnloadTilesPlugin,
} from "3d-tiles-renderer/plugins";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import type { BuildingTypeId, Design, Envelope, LngLat } from "../types";
import { buildOverlay, disposeTree, type Tint } from "./overlay";
import { LabelLayer } from "./label-layer";
import { headingDeg, type SceneLabel } from "./labels";
import { fitView, groundFromHits, toScene, type EarthOrigin } from "./placement";
import { makeFrame } from "../geometry/frame";

/** Google's hosted Draco decoder; the tiles' meshes are Draco compressed. */
const DRACO_DECODER = "https://www.gstatic.com/draco/versioned/decoders/1.5.7/";

// Kept modest for a normal laptop: Google's recommended error target and a smaller cache.
const ERROR_TARGET = 20;
const CACHE_MIN_BYTES = 160 * 1024 * 1024;
const CACHE_MAX_BYTES = 256 * 1024 * 1024;
const MAX_PIXEL_RATIO = 2;

const RAY_TOP = 3000;
/** Ground rays go down at the plot centre and at each corner pulled this far toward the centre. */
const CORNER_PULL = 0.2;

export interface EarthSceneCallbacks {
  /** Google's data credits for the tiles on screen, most frequent first. Empty while none show. */
  onAttributions: (text: string) => void;
  /** The root tileset failed: usually a bad key, a missing API or a blocked referrer. */
  onError: (message: string) => void;
  onLoading: (loading: boolean) => void;
  /** Tiles loaded so far, for the progress hint. */
  onTiles?: (loaded: number) => void;
  /** Compass heading of the camera, degrees clockwise from north. Called when it changes by half a degree or more. */
  onHeading?: (deg: number) => void;
}

export interface OverlayInput {
  ring: LngLat[];
  design: Design | null;
  buildingType: BuildingTypeId;
  envelope?: Envelope;
  /** Ring edges on a road; the opening view faces the first one. */
  roadEdges?: number[];
  /** The plot edge on the widest road, so the lobby faces it. */
  roadEdge?: [LngLat, LngLat];
  tint?: Tint;
}

export class EarthScene {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private tiles: TilesRenderer;
  private controls: EnvironmentControls;
  private overlay: THREE.Group | null = null;
  private labels: LabelLayer;
  private heading = NaN;
  private dir = new THREE.Vector3();
  /** Canvas size in CSS pixels, kept from the last resize so the frame loop never reads layout. */
  private viewW: number;
  private viewH: number;
  private resize: ResizeObserver;
  private raycaster = new THREE.Raycaster();
  /** Ground under the plot in scene units, from the tiles; null until a ray hits. */
  private ground: number | null = null;
  private nudgeM = 0;
  private topM = 30;
  /** Plot corners in scene metres (x, z), and the outward direction of the road side. */
  private footprint: THREE.Vector2[] = [];
  private facing = new THREE.Vector2(-0.6, -0.8).normalize();
  private userMoved = false;
  private lastCredits = "";
  private frame = 0;
  private started = performance.now();
  private firstShown = false;
  private lastLoaded = -1;
  private disposed = false;

  constructor(
    private container: HTMLElement,
    apiKey: string,
    origin: EarthOrigin,
    private cb: EarthSceneCallbacks,
  ) {
    const w = Math.max(container.clientWidth, 1);
    const h = Math.max(container.clientHeight, 1);
    this.viewW = w;
    this.viewH = h;

    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO));
    this.renderer.setSize(w, h);
    this.renderer.setClearColor(0xc9d6e3);
    this.renderer.domElement.style.touchAction = "none";
    container.appendChild(this.renderer.domElement);

    this.camera = new THREE.PerspectiveCamera(50, w / h, 1, 40000);

    // Tiles are unlit photos; the lights only shade our own model. A cool sky and warm ground bounce
    // plus a high sun from the south-east (+X west, +Z north) give lit and shaded walls like the photos.
    this.scene.add(new THREE.HemisphereLight(0xf2f6ff, 0x8a8170, 1.9));
    const sun = new THREE.DirectionalLight(0xfff1dc, 2.2);
    sun.position.set(-70, 160, -90);
    this.scene.add(sun);

    const draco = new DRACOLoader().setDecoderPath(DRACO_DECODER);
    this.tiles = new TilesRenderer();
    this.tiles.registerPlugin(new GoogleCloudAuthPlugin({ apiToken: apiKey, autoRefreshToken: true }));
    this.tiles.registerPlugin(new GLTFExtensionsPlugin({ dracoLoader: draco }));
    this.tiles.registerPlugin(new TileCompressionPlugin());
    this.tiles.registerPlugin(new UnloadTilesPlugin());
    this.tiles.registerPlugin(new ReorientationPlugin({ lat: origin.latRad, lon: origin.lonRad, recenter: true }));
    this.tiles.errorTarget = ERROR_TARGET;
    // Only tiles in view load, not their off-screen siblings: far fewer requests before the first picture.
    this.tiles.loadSiblings = false;
    this.tiles.lruCache.minBytesSize = CACHE_MIN_BYTES;
    this.tiles.lruCache.maxBytesSize = CACHE_MAX_BYTES;
    this.tiles.setCamera(this.camera);
    this.tiles.setResolutionFromRenderer(this.camera, this.renderer);
    this.scene.add(this.tiles.group);

    this.tiles.addEventListener("load-error", this.onLoadError);
    this.tiles.addEventListener("tiles-load-start", this.onLoadStart);
    this.tiles.addEventListener("tiles-load-end", this.onLoadEnd);

    this.controls = new EnvironmentControls(this.scene, this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.minDistance = 15;
    this.controls.maxDistance = 4000;
    this.controls.cameraRadius = 4;
    this.controls.addEventListener("start", this.onUserMove);

    this.labels = new LabelLayer(container);

    this.resize = new ResizeObserver(this.onResize);
    this.resize.observe(container);

    this.resetView();
    this.renderer.setAnimationLoop(this.tick);
  }

  /** Replaces our plot, design and envelope. */
  setOverlay({ ring, design, buildingType, envelope, roadEdges = [], roadEdge, tint }: OverlayInput): void {
    if (this.overlay) {
      this.scene.remove(this.overlay);
      disposeTree(this.overlay);
    }
    this.overlay = buildOverlay(ring, design, { groundY: 0, buildingType, envelope, tint, roadEdge });
    this.topM = Math.max(design?.heightM ?? 0, 10);
    const metric = makeFrame(ring);
    this.footprint = ring.map((p) => {
      const v = toScene(metric, p, 0);
      return new THREE.Vector2(v.x, v.z);
    });
    this.facing = facingFor(this.footprint, roadEdges[0]) ?? this.facing;
    this.placeOverlay();
    this.scene.add(this.overlay);
    if (!this.userMoved) this.resetView();
  }

  /** Moves our model up or down by a metre or so, if the found ground looks off. */
  setNudge(metres: number): void {
    this.nudgeM = metres;
    this.placeOverlay();
  }

  /**
   * Frames the whole design and the plot with room to spare, looking about 35 degrees down from the
   * road side (south-east when there is no road). The distance comes from the design's height and
   * footprint and the screen's shape, so a tall tower is never cut off at the top.
   */
  resetView(): void {
    const g = this.ground ?? 0;
    const { position, target } = fitView(this.footprint, this.topM, g, this.camera.fov, this.camera.aspect, this.facing);
    this.camera.position.copy(position);
    this.camera.lookAt(target);
    this.camera.updateMatrixWorld();
    this.controls.fallbackPlane.constant = -g;
  }

  /** Replaces the road, station, design and plot labels. */
  setLabels(labels: SceneLabel[]): void {
    this.labels.set(labels);
  }

  /** Turns the camera about the point it looks at until north is up the screen, keeping tilt and distance. */
  faceNorth(): void {
    const fwd = this.camera.getWorldDirection(new THREE.Vector3());
    const g = this.ground ?? 0;
    // The pivot is where the view centre meets the ground, or the plot when the camera looks above the horizon.
    const t = fwd.y < -1e-3 ? (g - this.camera.position.y) / fwd.y : NaN;
    const pivot = Number.isFinite(t) && t > 0 ? this.camera.position.clone().addScaledVector(fwd, t) : new THREE.Vector3(0, g, 0);
    const turn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), THREE.MathUtils.degToRad(headingDeg(fwd.x, fwd.z)));
    this.camera.position.sub(pivot).applyQuaternion(turn).add(pivot);
    this.camera.quaternion.premultiply(turn);
    this.camera.updateMatrixWorld();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.renderer.setAnimationLoop(null);
    this.resize.disconnect();
    this.controls.removeEventListener("start", this.onUserMove);
    this.controls.dispose();
    this.tiles.removeEventListener("load-error", this.onLoadError);
    this.tiles.removeEventListener("tiles-load-start", this.onLoadStart);
    this.tiles.removeEventListener("tiles-load-end", this.onLoadEnd);
    // Disposes every tile and plugin, including the Draco loader.
    this.tiles.dispose();
    if (this.overlay) disposeTree(this.overlay);
    this.labels.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }

  private placeOverlay(): void {
    if (!this.overlay) return;
    // Hidden until a ray finds the ground, so the model never floats or sinks on first paint.
    this.overlay.visible = this.ground !== null;
    this.overlay.position.y = (this.ground ?? 0) + this.nudgeM;
  }

  /** Casts rays straight down over the plot. Used only to seat our model; never stored or shown. */
  private probeGround(): void {
    if (!this.overlay) return;
    const outline = this.overlay.getObjectByName("plot-outline");
    const line = outline?.children.find((c) => (c as THREE.LineLoop).isLineLoop) as THREE.LineLoop | undefined;
    const pos = line?.geometry.getAttribute("position");
    const points: THREE.Vector2[] = [new THREE.Vector2(0, 0)];
    if (pos) {
      for (let i = 0; i < pos.count; i++) {
        points.push(new THREE.Vector2(pos.getX(i) * (1 - CORNER_PULL), pos.getZ(i) * (1 - CORNER_PULL)));
      }
    }
    const down = new THREE.Vector3(0, -1, 0);
    const hits: (number | null)[] = points.map(({ x, y }) => {
      this.raycaster.set(new THREE.Vector3(x, RAY_TOP, y), down);
      const hit = this.raycaster.intersectObject(this.tiles.group, true)[0];
      return hit ? hit.point.y : null;
    });
    const g = groundFromHits(hits);
    if (g === null) return;
    const first = this.ground === null;
    this.ground = g;
    this.placeOverlay();
    if (first && !this.userMoved) this.resetView();
    else this.controls.fallbackPlane.constant = -g;
  }

  private tick = (): void => {
    this.controls.update();
    this.camera.updateMatrixWorld();
    this.tiles.update();
    this.renderer.render(this.scene, this.camera);
    const ground = this.ground === null ? null : this.ground + this.nudgeM;
    this.labels.update(this.camera, ground, this.viewW, this.viewH);
    const fwd = this.camera.getWorldDirection(this.dir);
    const h = headingDeg(fwd.x, fwd.z);
    if (!(Math.abs(((h - this.heading + 540) % 360) - 180) < 0.5)) {
      this.heading = h;
      this.cb.onHeading?.(h);
    }
    // Credits change only as tiles come and go; reading them a few times a second is plenty.
    if (this.frame++ % 15 === 0) {
      const { loaded, visible } = this.stats();
      if (loaded !== this.lastLoaded) {
        this.lastLoaded = loaded;
        this.cb.onTiles?.(loaded);
      }
      // Seat the model as soon as tiles under the plot arrive, not only when the whole wave ends.
      if (this.ground === null && visible > 0) this.probeGround();
      if (!this.firstShown && visible > 0) {
        this.firstShown = true;
        console.info(`[photoreal] first tiles on screen after ${Math.round(performance.now() - this.started)} ms (${loaded} loaded)`);
      }
      const list = this.tiles.getAttributions([]) as { type: string; value: unknown }[];
      const text = list
        .filter((a) => a.type === "string" && typeof a.value === "string")
        .map((a) => a.value as string)
        .join("; ");
      if (text !== this.lastCredits) {
        this.lastCredits = text;
        this.cb.onAttributions(text);
      }
    }
  };

  private onResize = (): void => {
    const w = Math.max(this.container.clientWidth, 1);
    const h = Math.max(this.container.clientHeight, 1);
    this.viewW = w;
    this.viewH = h;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.tiles.setResolutionFromRenderer(this.camera, this.renderer);
  };

  private onUserMove = (): void => {
    this.userMoved = true;
  };

  private onLoadStart = (): void => this.cb.onLoading(true);

  /** The library keeps these counters but does not declare them in its types. */
  private stats(): Record<"loaded" | "failed" | "visible" | "active", number> {
    return (this.tiles as unknown as { stats: Record<"loaded" | "failed" | "visible" | "active", number> }).stats;
  }

  private onLoadEnd = (): void => {
    this.cb.onLoading(false);
    this.probeGround();
    // A short line per load wave, so a view that stays empty can be told apart from one still loading.
    const { loaded, failed, visible, active } = this.stats();
    const size = this.renderer.getSize(new THREE.Vector2());
    this.container.dataset.tilesVisible = String(visible);
    console.info(`[photoreal] ${Math.round(performance.now() - this.started)} ms: tiles loaded ${loaded}, visible ${visible}, active ${active}, failed ${failed}, canvas ${size.x}x${size.y}, ground ${this.ground === null ? "not found" : "found"}`);
  };

  private onLoadError = (e: { tile: unknown; url: string | URL }): void => {
    // A missing child tile is transient; only a failed root means the view cannot work.
    if (e.tile === null || String(e.url).includes("root.json")) {
      this.cb.onError("Google did not send the 3D tiles. The key may be wrong, the Map Tiles API off, or this site not allowed for the key.");
    }
  };
}

/** Outward direction (scene x, z) from the plot centre through the middle of a road edge. */
function facingFor(pts: THREE.Vector2[], edge: number | undefined): THREE.Vector2 | null {
  if (edge === undefined || pts.length < 3 || edge < 0 || edge >= pts.length) return null;
  const c = pts.reduce((a, p) => a.add(p), new THREE.Vector2()).divideScalar(pts.length);
  const a = pts[edge];
  const b = pts[(edge + 1) % pts.length];
  const out = new THREE.Vector2((a.x + b.x) / 2 - c.x, (a.y + b.y) / 2 - c.y);
  return out.lengthSq() > 1e-6 ? out.normalize() : null;
}
