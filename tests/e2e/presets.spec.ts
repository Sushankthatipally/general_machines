import { expect, test } from "@playwright/test";
import { PRESETS } from "../../src/lib/presets";
import { headline, headlineNum, notices, openInput, openPreset, readCards, readDesigns, watchErrors } from "./helpers";

test.describe("every preset loads from a share link with no errors", () => {
  for (const p of PRESETS) {
    test(p.id, async ({ page }) => {
      const errors = watchErrors(page);
      await openPreset(page, p.id);
      const cards = await readCards(page);
      expect(cards.length).toBe(3);
      await expect(page.locator("section[aria-labelledby=roads-h]")).toBeVisible();
      expect(errors).toEqual([]);
    });
  }
});

test("narrow soi: no high-rise, every design under 23 m", async ({ page }) => {
  await openPreset(page, "narrow-soi");
  expect(await headline(page, "Building size")).toBe("Low-rise");
  expect(await headlineNum(page, "Max height")).toBeLessThanOrEqual(23);
  for (const c of await readCards(page)) expect(c.heightM).toBeLessThan(23);
  await expect(page.getByText(/high-rise needs a road of at least 10 m/).first()).toBeVisible();
});

test("wide road: high-rise allowed, tower reaches FAR 6", async ({ page }) => {
  await openPreset(page, "wide-road");
  expect(await headline(page, "Building size")).toBe("High-rise");
  const [tower] = await readDesigns(page);
  expect(tower.far).toBeGreaterThan(5.9);
  expect(tower.heightM).toBeGreaterThan(23);
});

test("tiny plot: no buildable area, designs are empty and say why", async ({ page }) => {
  await openPreset(page, "tiny");
  expect((await notices(page)).join(" ")).toContain("Setbacks leave no buildable area");
  for (const d of await readDesigns(page)) {
    expect(d.floorArea).toBe(0);
    expect(d.floors).toBe(0);
    expect(d.text).toContain("No floor fits");
  }
});

test("office on a 12.5 m road is capped at 2,000 sqm", async ({ page }) => {
  await openPreset(page, "office-12m");
  expect(await headlineNum(page, "Max floor area")).toBe(2000);
  for (const d of await readDesigns(page)) expect(d.floorArea).toBeLessThanOrEqual(2000);
  const row = page.locator("section[aria-labelledby=checks-h] li").filter({ hasText: "Office size by road width" });
  await expect(row).toContainText("/ 2,000 sqm");
  await expect(row).toContainText("Pass");
});

test("corner plot: two road edges, the wider road rule is listed", async ({ page }) => {
  await openPreset(page, "corner");
  await expect(page.locator("input[id^=road-width-]")).toHaveCount(2);
  await expect(page.getByText("Two roads: use the wider road").first()).toBeVisible();
  await expect(page.getByText(/wider road|Sam Sen/i).first()).toBeVisible();
});

test("L-shape: six corners and a plot area near 1,200 sqm", async ({ page }) => {
  await openPreset(page, "l-shape");
  await expect(page.getByText(/6 corners/)).toBeVisible();
  const area = Number((await page.locator("section[aria-labelledby=plot-h] p.font-heading").innerText()).replace(/[^0-9]/g, ""));
  expect(area).toBeGreaterThan(1150);
  expect(area).toBeLessThan(1250);
});

test("preset input survives a switch to office and back", async ({ page }) => {
  const p = PRESETS.find((x) => x.id === "wide-road")!;
  await openInput(page, p.input);
  const before = await readDesigns(page);
  await page.getByRole("radio", { name: /Office/ }).click();
  await page.getByRole("radio", { name: /Condo/ }).click();
  expect((await readDesigns(page)).map((d) => d.floorArea)).toEqual(before.map((d) => d.floorArea));
});
