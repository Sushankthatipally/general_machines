import { expect, test } from "@playwright/test";
import { PRESETS } from "../../src/lib/presets";
import { answerArea, answerLine, chooseType, notices, openInput, openPreset, openTab, plotArea, readDesigns, typeTrigger, watchErrors } from "./helpers";

test.describe("every preset loads from a share link with no errors", () => {
  for (const p of PRESETS) {
    test(p.id, async ({ page }) => {
      const errors = watchErrors(page);
      await openPreset(page, p.id);
      expect((await readDesigns(page)).length).toBe(2);
      await expect(page.getByRole("list", { name: "Road frontage" })).toBeVisible();
      expect(errors).toEqual([]);
    });
  }
});

test("narrow soi: no high-rise, every design under 23 m", async ({ page }) => {
  await openPreset(page, "narrow-soi");
  const designs = await readDesigns(page);
  for (const d of designs) {
    expect(d.heightM).toBeLessThan(23);
    expect(d.line).not.toContain("high-rise");
  }
  await openTab(page, /^Rules/);
  await expect(page.locator("li[id^=rule-]").filter({ hasText: "High-rise and very large buildings" })).toBeVisible();
});

test("wide road: high-rise allowed, tower reaches FAR 6", async ({ page }) => {
  await openPreset(page, "wide-road");
  const [tower] = await readDesigns(page);
  expect(tower.line).toContain("high-rise");
  expect(tower.heightM).toBeGreaterThan(23);
  expect(tower.floorArea / (await plotArea(page))).toBeGreaterThan(5.9);
});

test("tiny plot: no buildable area, designs are empty and every type is blocked", async ({ page }) => {
  await openPreset(page, "tiny");
  expect((await notices(page)).join(" ")).toContain("Setbacks leave no buildable area");
  for (const d of await readDesigns(page)) {
    expect(d.floorArea).toBe(0);
    expect(d.floors).toBe(0);
  }
  await typeTrigger(page).click();
  const options = page.getByRole("option");
  await expect(options).toHaveCount(5);
  await expect(page.getByRole("option").getByText("Blocked", { exact: true })).toHaveCount(5);
  await expect(page.getByRole("option").getByText("Fits", { exact: true })).toHaveCount(0);
});

test("office on a 12.5 m road is capped at 2,000 sqm", async ({ page }) => {
  await openPreset(page, "office-12m");
  expect(await answerArea(page)).toBeLessThanOrEqual(2000);
  for (const d of await readDesigns(page)) expect(d.floorArea).toBeLessThanOrEqual(2000);
  const checks = await openTab(page, /^Checks/);
  const row = checks.locator("li").filter({ hasText: "Office size by road width" });
  await expect(row).toContainText("/ 2,000 sqm");
  await expect(row).toContainText("Pass");
});

test("corner plot: two road edges, the wider-road rule is listed", async ({ page }) => {
  await openPreset(page, "corner");
  await expect(page.getByRole("list", { name: "Road frontage" }).locator("li")).toHaveCount(2);
  await openTab(page, /^Rules/);
  await expect(page.locator("li[id^=rule-]").filter({ hasText: "Two roads: use the wider road" })).toBeVisible();
});

test("L-shape: six corners and a plot area near 1,200 sqm", async ({ page }) => {
  await openPreset(page, "l-shape");
  await expect(page.getByText(/6 corners/)).toBeVisible();
  const area = await plotArea(page);
  expect(area).toBeGreaterThan(1150);
  expect(area).toBeLessThan(1250);
});

test("preset answer survives a switch to office and back", async ({ page }) => {
  const p = PRESETS.find((x) => x.id === "wide-road")!;
  await openInput(page, p.input);
  const before = await answerLine(page);
  await chooseType(page, "Office");
  await chooseType(page, "Condo");
  await expect.poll(() => answerLine(page)).toBe(before);
});
