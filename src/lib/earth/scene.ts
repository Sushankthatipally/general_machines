/**
 * The Photoreal 3D scene: Google Photorealistic 3D Tiles re-centred on the plot, with our
 * plot, design and envelope drawn on top. Browser only. Create it, feed it the overlay,
 * and call dispose() when the view closes.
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
import type { Design, Envelope, LngLat } from "../types";
import { buildOverlay, disposeTree } from "./overlay";
import { groundFromHits, type EarthOrigin } from "./placement";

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
}

export interface OverlayInput {
  ring: LngLat[];
  design: Design | null;
  envelope?: Envelope;
}

export class EarthScene {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private tiles: TilesRenderer;
  private controls: EnvironmentControls;
  private overlay: THREE.Group | null = null;
  private resize: ResizeObserver;
  private raycaster = new THREE.Raycaster();
  /** Ground under the plot in scene units, from the tiles; null until a ray hits. */
  private ground: number | null = null;
  private nudgeM = 0;
  private topM = 30;
  private userMoved = false;
  private lastCredits = "";
  private frame = 0;
  private disposed = false;

  constructor(
    private container: HTMLElement,
    apiKey: string,
    origin: EarthOrigin,
    private cb: EarthSceneCallbacks,
  ) {
    const w = Math.max(container.clientWidth, 1);
    const h = Math.max(container.clientHeight, 1);

    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO));
    this.renderer.setSize(w, h);
    this.renderer.setClearColor(0xc9d6e3);
    this.renderer.domElement.style.touchAction = "none";
    container.appendChild(this.renderer.domElement);

    this.camera = new THREE.PerspectiveCamera(50, w / h, 1, 40000);

    // Tiles are unlit textures; the lights only shade our own model.
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x6b7280, 1.4));
    const sun = new THREE.DirectionalLight(0xffffff, 1.8);
    sun.position.set(60, 140, -90);
    this.scene.add(sun);

    const draco = new DRACOLoader().setDecoderPath(DRACO_DECODER);
    this.tiles = new TilesRenderer();
    this.tiles.registerPlugin(new GoogleCloudAuthPlugin({ apiToken: apiKey, autoRefreshToken: true }));
    this.tiles.registerPlugin(new GLTFExtensionsPlugin({ dracoLoader: draco }));
    this.tiles.registerPlugin(new TileCompressionPlugin());
    this.tiles.registerPlugin(new UnloadTilesPlugin());
    this.tiles.registerPlugin(new ReorientationPlugin({ lat: origin.latRad, lon: origin.lonRad, recenter: true }));
    this.tiles.errorTarget = ERROR_TARGET;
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

    this.resize = new ResizeObserver(this.onResize);
    this.resize.observe(container);

    this.resetView();
    this.renderer.setAnimationLoop(this.tick);
  }

  /** Replaces our plot, design and envelope. */
  setOverlay({ ring, design, envelope }: OverlayInput): void {
    if (this.overlay) {
      this.scene.remove(this.overlay);
      disposeTree(this.overlay);
    }
    this.overlay = buildOverlay(ring, design, { groundY: 0, envelope });
    this.topM = Math.max(design?.heightM ?? 0, 10);
    this.placeOverlay();
    this.scene.add(this.overlay);
  }

  /** Moves our model up or down by a metre or so, if the found ground looks off. */
  setNudge(metres: number): void {
    this.nudgeM = metres;
    this.placeOverlay();
  }

  /** Looks at the plot from the south-east, a little above the design's top. */
  resetView(): void {
    const g = this.ground ?? 0;
    const d = Math.max(140, this.topM * 3);
    // Scene axes: +X west, +Z north. South-east is -X, -Z.
    this.camera.position.set(-0.7 * d, g + 0.9 * d, -0.9 * d);
    this.camera.lookAt(0, g + this.topM * 0.35, 0);
    this.camera.updateMatrixWorld();
    this.controls.fallbackPlane.constant = -g;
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
    // Credits change only as tiles come and go; reading them a few times a second is plenty.
    if (this.frame++ % 15 === 0) {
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
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.tiles.setResolutionFromRenderer(this.camera, this.renderer);
  };

  private onUserMove = (): void => {
    this.userMoved = true;
  };

  private onLoadStart = (): void => this.cb.onLoading(true);

  private onLoadEnd = (): void => {
    this.cb.onLoading(false);
    this.probeGround();
  };

  private onLoadError = (e: { tile: unknown; url: string | URL }): void => {
    // A missing child tile is transient; only a failed root means the view cannot work.
    if (e.tile === null || String(e.url).includes("root.json")) {
      this.cb.onError("Google did not send the 3D tiles. The key may be wrong, the Map Tiles API off, or this site not allowed for the key.");
    }
  };
}
