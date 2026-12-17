import { expect, test, type Page } from "@playwright/test";
import { decodeInput } from "../../src/lib/share";
import type { BuildingTypeId } from "../../src/lib/types";
import { chooseType, currentType, openInput, openPreset, preset, readDesigns, typeLabel, typeTrigger, watchErrors } from "./helpers";

const IDS: BuildingTypeId[] = ["condo", "serviced-apartment", "mixed-use", "hotel", "office"];

/** The building type in the address bar, once the delayed write has caught up with it. */
const typeInUrl = async (page: Page, want: BuildingTypeId) => {
  await expect
    .poll(() => decodeInput(new URL(page.url()).searchParams.get("p") ?? "")?.buildingType, { timeout: 10_000 })
    .toBe(want);
};

test("the type picker lists all five types, each with a Fits or Blocked mark, and each loads results", async ({ page }) => {
  const errors = watchErrors(page);
  await openPreset(page, "wide-road");
  await typeTrigger(page).click();
  await expect(page.getByRole("listbox", { name: "Building type" })).toBeVisible();
  const options = page.getByRole("option");
  await expect(options).toHaveCount(5);
  await expect(options.filter({ hasText: /Fits|Blocked/ })).toHaveCount(5);
  await page.keyboard.press("Escape");
  for (const id of IDS) {
    await chooseType(page, typeLabel(id));
    await expect(page.getByRole("region", { name: "Concept designs" })).toBeVisible();
    expect((await readDesigns(page)).length, id).toBeGreaterThanOrEqual(1);
    expect(await page.locator("body").innerText(), id).not.toMatch(/NaN|Infinity|undefined/);
  }
  expect(errors).toEqual([]);
});

test("the picker button shows what the current type gives on this plot", async ({ page }) => {
  await openPreset(page, "wide-road");
  await expect(typeTrigger(page)).toHaveAttribute("aria-label", /^Building type: Condo\. \d+ floors?, /);
  await chooseType(page, "Hotel");
  await expect(typeTrigger(page)).toHaveAttribute("aria-label", /^Building type: Hotel\./);
});

for (const id of ["hotel", "mixed-use", "serviced-apartment"] as const) {
  test(`a ${id} share link survives a reload`, async ({ page }) => {
    const errors = watchErrors(page);
    await openInput(page, { ...preset("wide-road").input, buildingType: id });
    expect(await currentType(page)).toBe(typeLabel(id));
    const before = (await readDesigns(page)).map((d) => d.floorArea);
    await page.reload();
    await expect(page.getByRole("region", { name: "Concept designs" })).toBeVisible({ timeout: 20_000 });
    expect(await currentType(page)).toBe(typeLabel(id));
    expect((await readDesigns(page)).map((d) => d.floorArea)).toEqual(before);
    expect(errors).toEqual([]);
  });
}

test("a type picked in the UI lands in the address bar and survives a reload", async ({ page }) => {
  await openPreset(page, "wide-road");
  await chooseType(page, "Hotel");
  await typeInUrl(page, "hotel");
  await page.reload();
  await expect.poll(() => currentType(page), { timeout: 20_000 }).toBe("Hotel");
});

const launcher = (page: Page) => page.getByRole("button", { name: "Ask about this plot" });
const dockOf = (page: Page) => page.getByRole("region", { name: "Chat about this plot" });
// The chat is only built in when NEXT_PUBLIC_CHAT is 1 (the live build sets it; a plain local build does not).
const SKIP_NO_CHAT = "chat is not enabled in this build";

test.describe("chat dock", () => {
  test("with a plot: opens with suggestion cards, answers a card, and closes", async ({ page }) => {
    const errors = watchErrors(page);
    await openPreset(page, "wide-road");
    test.skip((await launcher(page).count()) === 0, SKIP_NO_CHAT);
    await launcher(page).click();
    const dock = dockOf(page);
    await expect(dock).toBeVisible();
    const cards = dock.locator("button:not([aria-label])");
    await expect.poll(() => cards.count()).toBeGreaterThanOrEqual(3);
    await cards.first().click();
    await expect(dock.locator("[aria-live=polite]")).not.toContainText("Ask why a limit applies", { timeout: 30_000 });
    await expect(dock.getByRole("button", { name: "Copy answer" }).first()).toBeVisible({ timeout: 30_000 });
    await dock.getByRole("button", { name: "Close chat" }).click();
    await expect(dock).toHaveCount(0);
    await expect(launcher(page)).toBeVisible();
    // Without a model key the chat route answers 503 and the dock falls back to local answers; that is not a page error.
    expect(errors.filter((e) => !/status of 503/.test(e))).toEqual([]);
  });

  test("with no plot: 'Make a 1 rai plot here' proposes a plot and Make it draws it", async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto("/");
    await expect(page.getByRole("button", { name: "Try a sample plot" }).first()).toBeVisible();
    test.skip((await launcher(page).count()) === 0, SKIP_NO_CHAT);
    await page.waitForTimeout(2500); // the map has to be ready: "here" is the middle of the map
    await launcher(page).click();
    const dock = dockOf(page);
    await expect(dock.getByPlaceholder("Make a 1 rai plot here")).toBeEnabled();
    await dock.getByRole("button", { name: "Make a 1 rai plot here" }).click();
    const make = dock.getByRole("button", { name: "Make it" });
    await expect(make).toBeVisible({ timeout: 30_000 });
    await expect(dock).toContainText("1 rai");
    await make.click();
    await expect(dock.getByRole("button", { name: "Made" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Concept designs" })).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText(/4 corners/)).toBeVisible();
    expect(errors.filter((e) => !/status of 503/.test(e))).toEqual([]);
  });
});

test.describe("Real-life view", () => {
  test("opens on the Street tab and shows the street or a calm message", async ({ page }) => {
    const errors = watchErrors(page);
    await openPreset(page, "wide-road");
    await page.getByRole("button", { name: "Real-life view" }).click();
    const dialog = page.getByRole("dialog", { name: /^Real-life view of/ });
    await expect(dialog).toBeVisible({ timeout: 20_000 });
    await expect(dialog.getByRole("radio", { name: "Street" })).toHaveAttribute("aria-checked", "true");
    // No Google Maps check in CI: either a canvas for the street scene, or a plain message saying why there is none.
    const canvas = dialog.locator("canvas");
    const message = dialog.getByText(/Street View|Finding the nearest/).first();
    await expect.poll(async () => (await canvas.count()) + (await message.count()), { timeout: 20_000 }).toBeGreaterThan(0);
    await expect(dialog.getByRole("radio", { name: "AI render" })).toBeVisible();
    await dialog.getByRole("button", { name: "Close" }).click();
    await expect(dialog).toHaveCount(0);
    // A refused or missing Street View key is reported on screen, not as a page error.
    expect(errors.filter((e) => !/Street View|maps\.googleapis|streetview|status of 4\d\d|status of 503/i.test(e))).toEqual([]);
  });
});

test.describe("client report", () => {
  test("renders sections 1 to 4 and 3b for a plot", async ({ page }) => {
    const errors = watchErrors(page);
    const code = new URL((await (async () => {
      await openPreset(page, "wide-road");
      await expect.poll(() => new URL(page.url()).searchParams.get("p")).not.toBeNull();
      return page.url();
    })())).searchParams.get("p")!;
    await page.goto(`/report?p=${code}`);
    await expect(page.getByRole("region", { name: "Cover" })).toBeVisible({ timeout: 20_000 });
    for (const id of ["s1", "s2", "s3", "s3b", "s4"]) await expect(page.locator(`#${id}`), id).toBeAttached();
    await expect(page.locator("#s1")).toContainText("Section 1");
    await expect(page.locator("#s3b")).toContainText("Section 3b");
    await expect(page.locator("#s4")).toContainText("Section 4");
    expect(await page.locator("body").innerText()).not.toMatch(/NaN|Infinity|undefined/);
    expect(errors).toEqual([]);
  });

  test("a report link with no plot says so", async ({ page }) => {
    await page.goto("/report");
    await expect(page.getByText("This report link has no plot")).toBeVisible();
    await page.goto("/report?p=junk");
    await expect(page.getByText("This report link has no plot")).toBeVisible();
  });
});
