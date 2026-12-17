import { expect, type Locator, type Page } from "@playwright/test";
import { PRESETS, type Preset } from "../../src/lib/presets";
import { decodeInput, encodeInput } from "../../src/lib/share";
import type { LngLat, PlotInput } from "../../src/lib/types";

export const preset = (id: string): Preset => {
  const p = PRESETS.find((x) => x.id === id);
  if (!p) throw new Error(`No preset ${id}`);
  return p;
};

/** Collects console errors and uncaught page errors. Call before page.goto. */
export function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (m) => {
    // The live site sits behind a rate limiter that answers 429 when several browsers load it at once. Not an app error.
    if (m.type() === "error" && !/status of 429/.test(m.text())) errors.push(m.text());
  });
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  // Name the rate-limited files, so a dead page can be traced to the one that was refused.
  page.on("response", (r) => {
    if (r.status() === 429 || r.status() >= 500) console.log(`${r.status()} from ${r.url()}`);
  });
  return errors;
}

export const shareUrl = (input: PlotInput, extra = "") => `/?p=${encodeInput(input)}${extra}`;

export async function openInput(page: Page, input: PlotInput, extra = "") {
  await page.goto(shareUrl(input, extra));
  await expect(page.getByRole("region", { name: "Concept designs" })).toBeVisible({ timeout: 20_000 });
}

export async function openPreset(page: Page, id: string) {
  await openInput(page, preset(id).input);
}

export async function openSample(page: Page) {
  await page.goto("/");
  await mapHandle(page);
  await page.getByRole("button", { name: "Try a sample plot" }).first().click();
  await expect(page.getByRole("region", { name: "Concept designs" })).toBeVisible({ timeout: 20_000 });
}

const num = (s: string) => Number(s.replace(/[^0-9.\-]/g, ""));

/** Numbers roll when they change; wait until the text stops changing before reading it. */
export async function settled(locator: Locator): Promise<string> {
  let last = "";
  for (let i = 0; i < 20; i++) {
    const now = await locator.innerText();
    if (now === last) return now;
    last = now;
    await locator.page().waitForTimeout(250);
  }
  return last;
}

const answerSection = (page: Page) => page.locator("section[aria-labelledby=answer-h]");

/** The floor area in the answer card, "You can build about N sqm". */
export async function answerArea(page: Page): Promise<number> {
  const t = await settled(answerSection(page).locator("p.font-heading"));
  return num(t.replace(/sqm/, ""));
}

/** The sentence under it, for example "16 floors, 51.2 m tall (high-rise), 212 units, condo." */
export const answerLine = async (page: Page) => (await settled(answerSection(page).locator("p").nth(1))).trim();

export interface Design {
  name: string;
  passes: boolean;
  floors: number;
  heightM: number;
  floorArea: number;
  line: string;
}

/** The two designs. Each is selected in turn to read its floor area from the answer card; the first is selected again at the end. */
export async function readDesigns(page: Page): Promise<Design[]> {
  const region = page.getByRole("region", { name: "Concept designs" });
  const buttons = region.locator("section[aria-label=Designs] button[aria-pressed]");
  const n = await buttons.count();
  const out: Design[] = [];
  for (let i = 0; i < n; i++) {
    const b = buttons.nth(i);
    if ((await b.getAttribute("aria-pressed")) !== "true") await b.click();
    await expect(b).toHaveAttribute("aria-pressed", "true");
    const text = await settled(b);
    const line = await answerLine(page);
    const m = line.match(/^(\d+) floors?, ([\d,.]+) m tall/);
    out.push({
      name: (await b.locator("span").first().innerText()).replace(/\s+(Fits|Fails)\s*$/, "").trim(),
      passes: /Fits/.test(text),
      floors: m ? Number(m[1]) : 0,
      heightM: m ? num(m[2]) : 0,
      floorArea: await answerArea(page),
      line,
    });
  }
  if (n > 0) await buttons.first().click();
  return out;
}

/** The legal limit in sqm, from the switch label "The most the setbacks and height allow: N sqm". */
export async function legalLimit(page: Page): Promise<number> {
  const t = await page.getByText(/The most the setbacks and height allow/).first().innerText();
  return num(t.split(":")[1].replace(/sqm.*/, ""));
}

/** The plot area in sqm from step 1 of the left panel. */
export async function plotArea(page: Page): Promise<number> {
  return num((await settled(page.locator("section[aria-labelledby=step-1-h] p.font-heading").first())).split("sqm")[0]);
}

export const plotAreaText = async (page: Page) => (await settled(page.locator("section[aria-labelledby=step-1-h] p.font-heading").first())).split("(")[0].trim();

/** Opens a details tab (Checks, Rules, Permits) if it is not open; clicking an open tab would close it. */
export async function openTab(page: Page, name: RegExp | string) {
  const tab = page.getByRole("tablist", { name: "Details" }).getByRole("tab", { name });
  if ((await tab.getAttribute("aria-selected")) !== "true") await tab.click();
  await expect(tab).toHaveAttribute("aria-selected", "true");
  return page.getByRole("tabpanel").last();
}

const TYPE_LABEL: Record<string, string> = {
  condo: "Condo",
  "serviced-apartment": "Serviced apartment",
  "mixed-use": "Mixed-use",
  hotel: "Hotel",
  office: "Office",
};
export const typeLabel = (id: string) => TYPE_LABEL[id];

export const typeTrigger = (page: Page) => page.locator("button[aria-haspopup=listbox]").first();

/** The building type shown on the picker button. */
export async function currentType(page: Page): Promise<string> {
  const label = (await typeTrigger(page).getAttribute("aria-label")) ?? "";
  return label.replace(/^Building type: /, "").split(".")[0];
}

export async function chooseType(page: Page, label: string) {
  await typeTrigger(page).click();
  await page.getByRole("option", { name: new RegExp(`^${label}`) }).click();
  await expect.poll(() => currentType(page)).toBe(label);
}

/** Sets a road width. The field sits behind the Edit button unless the width is missing. */
export async function setRoadWidth(page: Page, value: string, nth = 0) {
  const input = page.locator("input[id^=road-width-]").nth(nth);
  if (!(await input.isVisible())) {
    await page.getByRole("list", { name: "Road frontage" }).getByRole("button", { name: "Edit" }).nth(nth).click();
  }
  await input.fill(value);
}

export const roadInput = (page: Page, nth = 0): Locator => page.locator("input[id^=road-width-]").nth(nth);

/** Every visible alert or status notice in the results panel. */
export async function notices(page: Page): Promise<string[]> {
  return page.locator("aside [role=alert], aside [role=status]").allInnerTexts();
}

/** Reaches the MapLibre map instance through React internals. Test helper only. */
export async function mapHandle(page: Page) {
  await page.waitForFunction(() => !!document.querySelector(".maplibregl-canvas"));
  await page.evaluate(() => {
    const el = document.querySelector(".maplibregl-map") as HTMLElement & Record<string, unknown>;
    const key = Object.keys(el).find((k) => k.startsWith("__reactFiber$"))!;
    let f = el[key] as { memoizedState: unknown; return: unknown } | null;
    for (let i = 0; f && i < 40; i++, f = f.return as typeof f) {
      let h = f.memoizedState as { memoizedState: { current?: { project?: unknown } }; next: unknown } | null;
      for (let j = 0; h && j < 40; j++, h = h.next as typeof h) {
        const c = h.memoizedState;
        if (c && typeof c === "object" && c.current && typeof c.current.project === "function") {
          (window as unknown as { __map: unknown }).__map = c.current;
          return;
        }
      }
    }
    throw new Error("map not found");
  });
  // The drawing tool starts after the map style has loaded; clicking sooner is silently ignored.
  await page.waitForFunction(() => (window as unknown as { __map: { loaded(): boolean } }).__map.loaded(), undefined, { timeout: 30_000 });
  await page.waitForTimeout(800);
}

/** Screen position of a lng/lat on the page. */
export async function screenPoint(page: Page, p: LngLat): Promise<{ x: number; y: number }> {
  const box = (await page.locator(".maplibregl-canvas").boundingBox())!;
  const pt = await page.evaluate(
    (ll) => {
      const m = (window as unknown as { __map: { project(l: number[]): { x: number; y: number } } }).__map;
      const r = m.project(ll);
      return { x: r.x, y: r.y };
    },
    p,
  );
  return { x: box.x + pt.x, y: box.y + pt.y };
}

/** The plot ring as stored in the address bar, once the debounced write has happened. */
export async function ringFromUrl(page: Page): Promise<LngLat[]> {
  await expect.poll(() => new URL(page.url()).searchParams.get("p")).not.toBeNull();
  await page.waitForTimeout(600);
  const code = new URL(page.url()).searchParams.get("p")!;
  return decodeInput(code)!.ring;
}

export async function pointerClick(page: Page, x: number, y: number) {
  await page.mouse.move(x - 4, y - 4);
  await page.mouse.move(x, y, { steps: 3 });
  await page.waitForTimeout(60);
  await page.mouse.down();
  await page.waitForTimeout(30);
  await page.mouse.up();
  await page.waitForTimeout(120);
}

export async function mapBox(page: Page) {
  return (await page.locator(".maplibregl-canvas").boundingBox())!;
}

/** Draws a polygon with real pointer clicks. Points are pixel offsets from a spot in the upper right of the map. */
export async function drawPolygon(page: Page, offsets: [number, number][], finish: "done" | "none" = "done") {
  await page.goto("/");
  await mapHandle(page);
  // Zoom in so the clicks make a plot about the size of one rai, small enough to sit inside a block (a plot over a road is blocked).
  await page.evaluate(() => (window as unknown as { __map: { jumpTo(o: object): void } }).__map.jumpTo({ zoom: 19.3 }));
  await page.waitForTimeout(1200);
  await page.getByRole("button", { name: "Draw your plot" }).first().click();
  await page.waitForTimeout(300);
  const box = await mapBox(page);
  // The legend sits bottom left and the toolbar along the top; keep the clicks clear of both.
  const cx = box.x + box.width * 0.6;
  const cy = box.y + box.height * 0.38;
  for (const [dx, dy] of offsets) await pointerClick(page, cx + dx, cy + dy);
  if (finish === "done") await page.getByRole("button", { name: "Done" }).click();
}

export const SQUARE: [number, number][] = [
  [-100, -100],
  [100, -100],
  [100, 100],
  [-100, 100],
];
export const L_SHAPE: [number, number][] = [
  [-100, -100],
  [0, -100],
  [0, 0],
  [100, 0],
  [100, 100],
  [-100, 100],
];
export const BOW_TIE: [number, number][] = [
  [-100, -100],
  [100, 100],
  [100, -100],
  [-100, 100],
];

/** Measures long frames during `ms` of page activity driven by `drive`. */
export async function measureFrames(page: Page, drive: () => Promise<void>) {
  await page.evaluate(() => {
    const w = window as unknown as { __frames: number[]; __stop: boolean };
    w.__frames = [];
    w.__stop = false;
    let last = performance.now();
    const tick = (t: number) => {
      w.__frames.push(t - last);
      last = t;
      if (!w.__stop) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await drive();
  return page.evaluate(() => {
    const w = window as unknown as { __frames: number[]; __stop: boolean };
    w.__stop = true;
    const f = w.__frames.slice(2);
    return { count: f.length, max: Math.max(...f), over200: f.filter((x) => x > 200).length, over100: f.filter((x) => x > 100).length };
  });
}
