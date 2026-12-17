/**
 * DOM labels over the Photoreal 3D canvas: road names, stations and the design and plot tags.
 * Each frame projects every label, hides those behind the camera, drops overlaps with
 * declutter() and scales the rest with distance. Browser only.
 */
import { Vector3, type PerspectiveCamera } from "three";
import { declutter, labelScale, rotatedBounds, uprightAngle, type SceneLabel, type ScreenBox } from "./labels";

interface Item {
  label: SceneLabel;
  el: HTMLDivElement;
  w: number;
  h: number;
  /** Tags stand on their anchor; road and station labels are centred on it. */
  standing: boolean;
  shown: boolean;
}

const FONT = "600 12px/1.2 ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif";
const HALO = "0 0 2px rgba(0,0,0,.95), 0 0 5px rgba(0,0,0,.7), 0 1px 8px rgba(0,0,0,.5)";
/** Points this far along a road give its direction on screen. */
const DIR_STEP_M = 10;

function makeEl(l: SceneLabel): HTMLDivElement {
  const el = document.createElement("div");
  el.dataset.label = l.kind;
  el.style.cssText = `position:absolute;left:0;top:0;white-space:nowrap;pointer-events:none;font:${FONT};opacity:0;transform-origin:0 0;will-change:transform;`;
  if (l.kind === "road") {
    el.style.color = "#fff";
    el.style.textShadow = HALO;
    el.style.letterSpacing = "0.01em";
    el.textContent = l.text;
    return el;
  }
  const pill = document.createElement("div");
  pill.style.cssText =
    "display:flex;align-items:center;gap:6px;border-radius:999px;padding:4px 10px;box-shadow:0 2px 10px rgba(0,0,0,.35);";
  if (l.kind === "station") {
    pill.style.background = "rgba(17,20,32,.82)";
    pill.style.color = "#fff";
    pill.style.padding = "3px 9px 3px 6px";
    for (const c of l.colours ?? []) {
      const dot = document.createElement("span");
      dot.style.cssText = `width:9px;height:9px;border-radius:999px;background:${c};box-shadow:0 0 0 1.5px #fff;flex:none;`;
      pill.appendChild(dot);
    }
  } else if (l.kind === "design") {
    pill.style.background = "#2f45d8";
    pill.style.color = "#fff";
  } else {
    pill.style.background = "#ffc83d";
    pill.style.color = "#1b1d24";
  }
  const text = document.createElement("span");
  text.textContent = l.text;
  pill.appendChild(text);
  if (l.sub) {
    const sub = document.createElement("span");
    sub.textContent = l.sub;
    sub.style.cssText = "font-weight:500;opacity:.72;";
    pill.appendChild(sub);
  }
  el.appendChild(pill);
  if (l.kind === "design" || l.kind === "plot") {
    // A short stem from the tag down to the point it marks.
    const stem = document.createElement("div");
    stem.style.cssText = `width:2px;height:12px;margin:0 auto;background:${l.kind === "design" ? "#2f45d8" : "#ffc83d"};`;
    el.appendChild(stem);
  }
  return el;
}

export class LabelLayer {
  readonly root: HTMLDivElement;
  private items: Item[] = [];
  private v = new Vector3();
  private w2 = new Vector3();
  private fade: string;

  constructor(container: HTMLElement) {
    this.root = document.createElement("div");
    this.root.style.cssText = "position:absolute;inset:0;overflow:hidden;pointer-events:none;";
    this.root.setAttribute("aria-hidden", "true");
    container.appendChild(this.root);
    const reduce = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.fade = reduce ? "" : "opacity 160ms ease-out";
  }

  set(labels: SceneLabel[]): void {
    for (const it of this.items) it.el.remove();
    this.items = labels.map((label) => {
      const el = makeEl(label);
      el.style.transition = this.fade;
      this.root.appendChild(el);
      return { label, el, w: 0, h: 0, standing: label.kind === "design" || label.kind === "plot", shown: false };
    });
    // One layout pass for the whole batch.
    for (const it of this.items) {
      it.w = it.el.offsetWidth;
      it.h = it.el.offsetHeight;
    }
  }

  /** Places the labels for this frame. groundY is null until the ground under the plot is known. */
  update(camera: PerspectiveCamera, groundY: number | null, viewW: number, viewH: number): void {
    if (groundY === null) {
      for (const it of this.items) this.show(it, false);
      return;
    }
    const boxes: ScreenBox[] = [];
    const placed = new Map<string, { x: number; y: number; angle: number; scale: number }>();
    for (const it of this.items) {
      const l = it.label;
      if (!it.w) {
        it.w = it.el.offsetWidth;
        it.h = it.el.offsetHeight;
      }
      // Scene frame: east is -X, north is +Z.
      this.v.set(-l.at.x, groundY + l.heightM, l.at.y);
      const dist = this.v.distanceTo(camera.position);
      this.w2.copy(this.v).applyMatrix4(camera.matrixWorldInverse);
      if (this.w2.z >= -camera.near) continue; // behind the camera
      this.v.project(camera);
      if (this.v.z > 1) continue;
      const x = (this.v.x + 1) * 0.5 * viewW;
      const y = (1 - this.v.y) * 0.5 * viewH;
      let angle = 0;
      if (l.dir) {
        this.w2.set(-(l.at.x + l.dir.x * DIR_STEP_M), groundY + l.heightM, l.at.y + l.dir.y * DIR_STEP_M).project(camera);
        const x2 = (this.w2.x + 1) * 0.5 * viewW;
        const y2 = (1 - this.w2.y) * 0.5 * viewH;
        angle = uprightAngle(x2 - x, y2 - y);
      }
      const scale = labelScale(dist);
      const b = rotatedBounds(it.w * scale, it.h * scale, angle);
      boxes.push({
        id: l.id,
        x,
        y: it.standing ? y - b.h / 2 : y,
        w: b.w,
        h: b.h,
        priority: l.priority,
        pinned: l.pinned,
      });
      placed.set(l.id, { x, y, angle, scale });
    }
    const shown = declutter(boxes, viewW, viewH);
    for (const it of this.items) {
      const p = placed.get(it.label.id);
      const on = !!p && shown.has(it.label.id);
      if (on && p) {
        // Turned and scaled about the anchor, then shifted so the anchor is the label's centre (or a tag's foot).
        const shift = it.standing ? "-50%,-100%" : "-50%,-50%";
        it.el.style.transform = `translate(${p.x.toFixed(1)}px,${p.y.toFixed(1)}px) rotate(${p.angle.toFixed(1)}deg) scale(${p.scale.toFixed(3)}) translate(${shift})`;
      }
      this.show(it, on);
    }
  }

  dispose(): void {
    this.root.remove();
    this.items = [];
  }

  private show(it: Item, on: boolean): void {
    if (it.shown === on) return;
    it.shown = on;
    it.el.style.opacity = on ? "1" : "0";
  }
}
