/**
 * The Street View viewer: a panorama on the inside of a sphere around the camera, with the
 * design drawn into the same space. The camera only turns and zooms; it never moves.
 * Scene axes: east +X, up +Y, north -Z (as the shared building model).
 */
import * as THREE from "three";
import { buildDesignObject } from "../facade";
import { makeFrame } from "../geometry/frame";
import type { BuildingTypeId, Design, LngLat } from "../types";
import { MAX_FOV, MIN_FOV, cameraYawRad, sphereYawRad } from "./pano";

/** Design opacity: the photo cannot hide the parts behind real trees or poles, so let it show through a little. */
const DESIGN_OPACITY = 0.85;
const PLOT_COLOR = 0xffc83d;
const SPHERE_RADIUS = 900;
const KEY_STEP_DEG = 5;

export interface View {
  heading: number;
  pitch: number;
  fov: number;
}

const clampView = (v: View): View => ({
  heading: ((v.heading % 360) + 360) % 360,
  pitch: Math.min(85, Math.max(-85, v.pitch)),
  fov: Math.min(MAX_FOV, Math.max(MIN_FOV, v.fov)),
});

/**
 * The design as the shared styled building, slightly see-through, with the plot outlined and
 * lightly filled on the ground so its placement reads at a glance. Origin at the plot frame
 * origin, x east, y up, z south.
 */
export function buildStreetDesign(
  design: Design,
  buildingType: BuildingTypeId,
  ring: LngLat[],
  roadEdge?: [LngLat, LngLat],
): THREE.Group {
  const root = new THREE.Group();
  root.name = "street-design";
  const building = buildDesignObject(design, buildingType, ring, { roadEdge });
  building.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    for (const mat of [o.material].flat() as THREE.Material[]) {
      mat.transparent = true;
      mat.opacity = Math.min(mat.opacity, DESIGN_OPACITY);
    }
  });
  root.add(building);

  const frame = makeFrame(ring);
  const local = ring.map((p) => frame.toLocal(p));
  if (local.length >= 3) {
    const fill = new THREE.ShapeGeometry(new THREE.Shape(local.map(({ x, y }) => new THREE.Vector2(x, y))));
    fill.rotateX(-Math.PI / 2); // plan y (north) to -z
    fill.translate(0, 0.03, 0);
    const plot = new THREE.Mesh(
      fill,
      new THREE.MeshBasicMaterial({ color: PLOT_COLOR, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide }),
    );
    plot.name = "plot";
    root.add(plot);
    const pts = local.map(({ x, y }) => new THREE.Vector3(x, 0.08, -y));
    pts.push(pts[0].clone());
    const outline = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: PLOT_COLOR }));
    outline.name = "plot-outline";
    root.add(outline);
  }
  return root;
}

function disposeTree(obj: THREE.Object3D) {
  obj.traverse((o) => {
    const m = o as THREE.Mesh;
    m.geometry?.dispose();
    for (const mat of [m.material ?? []].flat()) (mat as THREE.Material).dispose();
    if (o instanceof THREE.InstancedMesh) o.dispose();
  });
}

export class StreetScene {
  readonly canvas: HTMLCanvasElement;
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(70, 1, 0.5, SPHERE_RADIUS * 2);
  private sphere: THREE.Mesh<THREE.SphereGeometry, THREE.MeshBasicMaterial>;
  private depthOnly = new THREE.MeshBasicMaterial({ colorWrite: false });
  private maskWhite = new THREE.MeshBasicMaterial({ color: 0xffffff });
  private texture: THREE.CanvasTexture | null = null;
  private design: THREE.Group | null = null;
  private view: View = { heading: 0, pitch: 0, fov: 70 };
  private frame = 0;
  private textureDirty = false;
  private pointers = new Map<number, { x: number; y: number }>();
  private pinchDist = 0;
  private resizeObserver: ResizeObserver;
  /** Called when the user turns or zooms, so the host can show a reset button. */
  onUserMove: (() => void) | null = null;

  constructor(private host: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.autoClear = false;
    this.canvas = this.renderer.domElement;
    this.canvas.style.display = "block";
    this.canvas.style.width = "100%";
    this.canvas.style.height = "100%";
    this.canvas.style.touchAction = "none";
    this.canvas.style.cursor = "grab";
    this.canvas.tabIndex = 0;
    this.canvas.setAttribute("aria-label", "Street View. Drag or use the arrow keys to look around, scroll or pinch to zoom.");
    host.appendChild(this.canvas);

    const geo = new THREE.SphereGeometry(SPHERE_RADIUS, 64, 32);
    geo.scale(-1, 1, 1);
    this.sphere = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0x111111, depthWrite: false }));
    this.sphere.renderOrder = -1;
    this.scene.add(this.sphere);

    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x80848c, 1.7));
    const sun = new THREE.DirectionalLight(0xffffff, 1.8);
    sun.position.set(0.35, 1, 0.55); // high and to the south, as in Bangkok
    this.scene.add(sun);

    this.camera.rotation.order = "YXZ";
    this.canvas.addEventListener("pointerdown", this.onDown);
    this.canvas.addEventListener("pointermove", this.onMove);
    this.canvas.addEventListener("pointerup", this.onUp);
    this.canvas.addEventListener("pointercancel", this.onUp);
    this.canvas.addEventListener("wheel", this.onWheel, { passive: false });
    this.canvas.addEventListener("keydown", this.onKey);
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(host);
    this.resize();
  }

  /** Shows a panorama canvas (it may still be filling in; call panoramaUpdated as tiles land). */
  setPanorama(source: HTMLCanvasElement, panoHeading: number) {
    this.texture?.dispose();
    this.texture = new THREE.CanvasTexture(source);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = Math.min(4, this.renderer.capabilities.getMaxAnisotropy());
    this.sphere.material.map = this.texture;
    this.sphere.material.color.set(0xffffff);
    this.sphere.material.needsUpdate = true;
    this.sphere.rotation.y = sphereYawRad(panoHeading);
    this.requestRender();
  }

  panoramaUpdated() {
    this.textureDirty = true;
    this.requestRender();
  }

  /** Replaces the design. Position is the plot centre in scene metres. */
  setDesign(group: THREE.Group | null, position?: { x: number; y: number; z: number }) {
    if (this.design) {
      this.scene.remove(this.design);
      disposeTree(this.design);
    }
    this.design = group;
    if (group) {
      if (position) group.position.set(position.x, position.y, position.z);
      this.scene.add(group);
    }
    this.requestRender();
  }

  setDesignVisible(visible: boolean) {
    if (this.design) this.design.visible = visible;
    this.requestRender();
  }

  setView(v: View) {
    this.view = clampView(v);
    this.requestRender();
  }

  /** Width over height of the view. */
  aspect(): number {
    return this.camera.aspect;
  }

  getView(): View {
    return { ...this.view };
  }

  /**
   * The current view read back twice in one go: the photo with the design drawn in, and the design
   * alone in white on black (no plot marking). The design is drawn even when hidden on screen.
   * Null before a design is placed.
   */
  captureFrames(): { photo: HTMLCanvasElement; mask: HTMLCanvasElement } | null {
    const design = this.design;
    if (!design) return null;
    // A WebGL canvas can be read in the same task as its render, so nothing here reaches the screen.
    const copy = () => {
      const c = document.createElement("canvas");
      c.width = this.canvas.width;
      c.height = this.canvas.height;
      c.getContext("2d")?.drawImage(this.canvas, 0, 0);
      return c;
    };
    const wasVisible = design.visible;
    design.visible = true;
    this.render();
    const photo = copy();

    const plot = ["plot", "plot-outline"].map((n) => design.getObjectByName(n)).filter((o) => o !== undefined);
    for (const o of plot) o.visible = false;
    this.sphere.visible = false;
    this.scene.overrideMaterial = this.maskWhite;
    this.renderer.setClearColor(0x000000, 1);
    this.renderer.clear();
    this.renderer.render(this.scene, this.camera);
    const mask = copy();
    this.scene.overrideMaterial = null;
    this.sphere.visible = true;
    for (const o of plot) o.visible = true;
    design.visible = wasVisible;
    this.requestRender();
    return { photo, mask };
  }

  private requestRender() {
    if (this.frame) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      this.render();
    });
  }

  private render() {
    if (this.texture && this.textureDirty) {
      this.texture.needsUpdate = true;
      this.textureDirty = false;
    }
    const { heading, pitch, fov } = this.view;
    this.camera.rotation.set((pitch * Math.PI) / 180, cameraYawRad(heading), 0, "YXZ");
    if (this.camera.fov !== fov) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
    // Photo first; then the design's depth alone, so only its nearest surfaces draw; then the design
    // blended over the photo. Without the depth pass the far walls of a see-through building show.
    this.renderer.clear();
    const design = this.design?.visible ? this.design : null;
    if (design) design.visible = false;
    this.renderer.render(this.scene, this.camera);
    if (design) {
      design.visible = true;
      this.sphere.visible = false;
      this.scene.overrideMaterial = this.depthOnly;
      this.renderer.render(this.scene, this.camera);
      this.scene.overrideMaterial = null;
      this.renderer.render(this.scene, this.camera);
      this.sphere.visible = true;
    }
  }

  private resize() {
    const w = Math.max(1, this.host.clientWidth);
    const h = Math.max(1, this.host.clientHeight);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.requestRender();
  }

  private moved(v: View) {
    this.setView(v);
    this.onUserMove?.();
  }

  private onDown = (e: PointerEvent) => {
    try {
      this.canvas.setPointerCapture(e.pointerId);
    } catch {
      // The pointer is already gone (a very quick tap); dragging still works without capture.
    }
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    this.canvas.style.cursor = "grabbing";
    if (this.pointers.size === 2) this.pinchDist = this.pointerSpread();
  };

  private onMove = (e: PointerEvent) => {
    const prev = this.pointers.get(e.pointerId);
    if (!prev) return;
    const next = { x: e.clientX, y: e.clientY };
    this.pointers.set(e.pointerId, next);
    if (this.pointers.size >= 2) {
      const d = this.pointerSpread();
      if (this.pinchDist > 0 && d > 0) this.moved({ ...this.view, fov: (this.view.fov * this.pinchDist) / d });
      this.pinchDist = d;
      return;
    }
    // Grab the photo: dragging right turns the view left. One screen height spans the field of view.
    const degPerPx = this.view.fov / Math.max(1, this.canvas.clientHeight);
    this.moved({
      ...this.view,
      heading: this.view.heading - (next.x - prev.x) * degPerPx,
      pitch: this.view.pitch + (next.y - prev.y) * degPerPx,
    });
  };

  private onUp = (e: PointerEvent) => {
    this.pointers.delete(e.pointerId);
    if (this.pointers.size < 2) this.pinchDist = 0;
    if (!this.pointers.size) this.canvas.style.cursor = "grab";
  };

  private onWheel = (e: WheelEvent) => {
    e.preventDefault();
    this.moved({ ...this.view, fov: this.view.fov * Math.exp(e.deltaY * 0.001) });
  };

  private onKey = (e: KeyboardEvent) => {
    const v = this.view;
    const step: Partial<Record<string, View>> = {
      ArrowLeft: { ...v, heading: v.heading - KEY_STEP_DEG },
      ArrowRight: { ...v, heading: v.heading + KEY_STEP_DEG },
      ArrowUp: { ...v, pitch: v.pitch + KEY_STEP_DEG },
      ArrowDown: { ...v, pitch: v.pitch - KEY_STEP_DEG },
      "+": { ...v, fov: v.fov / 1.15 },
      "=": { ...v, fov: v.fov / 1.15 },
      "-": { ...v, fov: v.fov * 1.15 },
    };
    const next = step[e.key];
    if (!next) return;
    e.preventDefault();
    this.moved(next);
  };

  private pointerSpread(): number {
    const [a, b] = [...this.pointers.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  }

  dispose() {
    cancelAnimationFrame(this.frame);
    this.resizeObserver.disconnect();
    this.canvas.removeEventListener("pointerdown", this.onDown);
    this.canvas.removeEventListener("pointermove", this.onMove);
    this.canvas.removeEventListener("pointerup", this.onUp);
    this.canvas.removeEventListener("pointercancel", this.onUp);
    this.canvas.removeEventListener("wheel", this.onWheel);
    this.canvas.removeEventListener("keydown", this.onKey);
    if (this.design) disposeTree(this.design);
    this.texture?.dispose();
    this.sphere.geometry.dispose();
    this.sphere.material.dispose();
    this.depthOnly.dispose();
    this.maskWhite.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.canvas.remove();
  }
}
