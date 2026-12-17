import { expect, test } from "@playwright/test";
import {
  BOW_TIE,
  L_SHAPE,
  SQUARE,
  drawPolygon,
  headlineNum,
  mapHandle,
  notices,
  readDesigns,
  ringFromUrl,
  screenPoint,
  watchErrors,
  pointerClick,
  mapBox,
  openInput,
  preset,
} from "./helpers";

const plotAreaText = (page: import("@playwright/test").Page) => page.locator("section[aria-labelledby=plot-h] p.font-heading").innerText();

test("draw a square: results appear", async ({ page }) => {
  const errors = watchErrors(page);
  await drawPolygon(page, SQUARE);
  await expect(page.getByRole("region", { name: "Concept designs" })).toBeVisible();
  await expect(page.getByText(/4 corners/)).toBeVisible();
  expect((await readDesigns(page)).length).toBeGreaterThanOrEqual(2);
  expect(errors).toEqual([]);
});

test("draw an L: six corners, results appear", async ({ page }) => {
  const errors = watchErrors(page);
  await drawPolygon(page, L_SHAPE);
  await expect(page.getByRole("region", { name: "Concept designs" })).toBeVisible();
  await expect(page.getByText(/6 corners/)).toBeVisible();
  expect(errors).toEqual([]);
});

test("Done with fewer than three corners does not make a plot", async ({ page }) => {
  const errors = watchErrors(page);
  await drawPolygon(page, SQUARE.slice(0, 2));
  await expect(page.getByRole("region", { name: "Concept designs" })).toHaveCount(0);
  await expect(page.getByText("Draw your plot").first()).toBeVisible();
  expect(errors).toEqual([]);
});

test("drag a corner: numbers change without a reload", async ({ page }) => {
  const errors = watchErrors(page);
  await drawPolygon(page, SQUARE);
  await expect(page.getByRole("region", { name: "Concept designs" })).toBeVisible();
  await mapHandle(page);
  await page.evaluate(() => ((window as unknown as { __marker: number }).__marker = 42));
  await page.waitForTimeout(1500); // camera reset finishes
  const ring = await ringFromUrl(page);
  const areaBefore = await plotAreaText(page);
  const openBefore = await headlineNum(page, "Open space needed");
  const from = await screenPoint(page, ring[2]);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + 60, from.y + 60, { steps: 12 });
  await page.mouse.up();
  await expect.poll(() => plotAreaText(page)).not.toBe(areaBefore);
  // A plot this big hits a floor area cap, so compare the open space needed, which follows the plot area.
  await expect.poll(() => headlineNum(page, "Open space needed")).not.toBe(openBefore);
  expect(await page.evaluate(() => (window as unknown as { __marker: number }).__marker)).toBe(42);
  expect(errors).toEqual([]);
});

test("bow tie plot shows the invalid shape state", async ({ page }) => {
  const errors = watchErrors(page);
  await drawPolygon(page, BOW_TIE);
  await page.waitForTimeout(1200);
  const text = (await notices(page)).join(" | ");
  expect(text).toContain("The plot outline crosses itself. Move a corner so the edges do not cross.");
  await expect(page.getByRole("region", { name: "Concept designs" })).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("a bow tie made by dragging a corner is flagged and the last good result is dimmed", async ({ page }) => {
  const errors = watchErrors(page);
  await drawPolygon(page, SQUARE);
  await expect(page.getByRole("region", { name: "Concept designs" })).toBeVisible();
  await mapHandle(page);
  await page.waitForTimeout(1500);
  const ring = await ringFromUrl(page);
  // Drag corner 0 across to the far side of corner 2 so two edges cross.
  const a = await screenPoint(page, ring[0]);
  const c = await screenPoint(page, ring[2]);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(c.x + 30, c.y - 20, { steps: 15 });
  await page.mouse.up();
  await page.waitForTimeout(800);
  const alerts = (await notices(page)).join(" | ");
  expect(alerts).toContain("The plot outline crosses itself");
  await expect(page.locator("[aria-disabled=true]").first()).toBeVisible();
  expect(errors).toEqual([]);
});

test("clear plot and redraw works", async ({ page }) => {
  const errors = watchErrors(page);
  await drawPolygon(page, SQUARE);
  await expect(page.getByRole("region", { name: "Concept designs" })).toBeVisible();
  await page.getByRole("button", { name: "Clear plot" }).click();
  await expect(page.getByRole("region", { name: "Concept designs" })).toHaveCount(0);
  await expect(page).not.toHaveURL(/[?&]p=/);
  await page.getByRole("button", { name: "Draw your plot" }).first().click();
  const box = await mapBox(page);
  for (const [dx, dy] of L_SHAPE) await pointerClick(page, box.x + box.width * 0.6 + dx, box.y + box.height * 0.38 + dy);
  await page.getByRole("button", { name: "Done" }).click();
  await expect(page.getByText(/6 corners/)).toBeVisible();
  expect(errors).toEqual([]);
});

test("clockwise and counter-clockwise drawing give the same plot area", async ({ page }) => {
  await drawPolygon(page, SQUARE);
  await expect(page.getByText(/4 corners/)).toBeVisible();
  await page.waitForTimeout(1500); // numbers roll when they change
  const cw = await plotAreaText(page);
  await drawPolygon(page, [...SQUARE].reverse());
  await expect(page.getByText(/4 corners/)).toBeVisible();
  // Pixel rounding can move the area by a square metre or two.
  const num = (t: string) => Number(t.replace(/[^0-9]/g, ""));
  await expect.poll(async () => Math.abs(num(await plotAreaText(page)) - num(cw)), { timeout: 10_000 }).toBeLessThanOrEqual(30);
});

test("a very thin plot gives a sensible message, not a crash", async ({ page }) => {
  const errors = watchErrors(page);
  // About 100 m long and 2 m wide, on the wide-road preset's frontage (clicks that close together would finish the polygon).
  const [lng, lat] = preset("wide-road").input.ring[0];
  await openInput(page, {
    ...preset("wide-road").input,
    ring: [
      [lng, lat],
      [lng + 0.0009, lat],
      [lng + 0.0009, lat + 0.000018],
      [lng, lat + 0.000018],
    ],
  });
  await expect(page.getByText(/4 corners/)).toBeVisible();
  expect((await notices(page)).join(" ")).toContain("Setbacks leave no buildable area");
  expect(await headlineNum(page, "Max height")).toBeGreaterThanOrEqual(0);
  expect(await page.locator("body").innerText()).not.toMatch(/NaN|Infinity/);
  expect(errors).toEqual([]);
});

test("duplicate and collinear corners do not crash", async ({ page }) => {
  const errors = watchErrors(page);
  await drawPolygon(page, [
    [-100, -100],
    [0, -100],
    [100, -100],
    [100, 100],
    [-100, 100],
  ]);
  await page.waitForTimeout(1000);
  expect(await page.locator("body").innerText()).not.toMatch(/Application error|Unhandled/);
  expect(errors).toEqual([]);
});
