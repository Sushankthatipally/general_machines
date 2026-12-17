import { expect, test, type Page } from "@playwright/test";
import { preset, openInput, openPreset, readDesigns, watchErrors } from "./helpers";
import type { BuildingTypeId } from "../../src/lib/types";

const TYPES: [BuildingTypeId, RegExp][] = [
  ["condo", /^Condo/],
  ["office", /^Office/],
  ["hotel", /^Hotel/],
  ["mixed-use", /^Mixed-use/],
  ["serviced-apartment", /^Serviced apt/],
];

const picker = (page: Page) => page.getByRole("radiogroup", { name: "Building type" });
const suggestions = (page: Page) => page.locator("section[aria-labelledby=suggest-h]");
const typeInUrl = async (page: Page) => {
  await expect.poll(() => new URL(page.url()).searchParams.get("p"), { timeout: 10_000 }).not.toBeNull();
  await page.waitForTimeout(700);
  const { decodeInput } = await import("../../src/lib/share");
  return decodeInput(new URL(page.url()).searchParams.get("p")!)?.buildingType;
};

test("the picker offers all five building types and each one loads results", async ({ page }) => {
  const errors = watchErrors(page);
  await openPreset(page, "wide-road");
  await expect(picker(page).getByRole("radio")).toHaveCount(5);
  for (const [id, name] of TYPES) {
    await picker(page).getByRole("radio", { name }).click();
    await expect(picker(page).getByRole("radio", { name })).toHaveAttribute("aria-checked", "true");
    await expect(page.getByRole("region", { name: "Concept designs" })).toBeVisible();
    expect((await readDesigns(page)).length, id).toBeGreaterThanOrEqual(1);
    expect(await page.locator("body").innerText(), id).not.toMatch(/NaN|Infinity|undefined/);
  }
  expect(errors).toEqual([]);
});

test("'What you could build here' lists every type and a row switches the type", async ({ page }) => {
  const errors = watchErrors(page);
  await openPreset(page, "wide-road");
  await expect(suggestions(page)).toBeVisible({ timeout: 10_000 });
  const rows = suggestions(page).locator("li button");
  await expect(rows).toHaveCount(5);
  for (const text of ["Condo", "Office", "Hotel"]) await expect(suggestions(page)).toContainText(text);
  await expect(suggestions(page).getByText(/Fits|Fails|Blocked/).first()).toBeVisible();

  const hotelRow = rows.filter({ hasText: /Hotel/ });
  await hotelRow.click();
  await expect(picker(page).getByRole("radio", { name: /^Hotel/ })).toHaveAttribute("aria-checked", "true");
  await expect(hotelRow).toHaveAttribute("aria-pressed", "true");
  await expect(hotelRow).toContainText("Showing");

  await rows.filter({ hasText: /Office/ }).click();
  await expect(picker(page).getByRole("radio", { name: /^Office/ })).toHaveAttribute("aria-checked", "true");
  expect(errors).toEqual([]);
});

test("suggestions on a tiny plot say blocked or fails, not a crash", async ({ page }) => {
  const errors = watchErrors(page);
  await openPreset(page, "tiny");
  await expect(suggestions(page)).toBeVisible({ timeout: 10_000 });
  await expect(suggestions(page).getByText("Fits", { exact: true })).toHaveCount(0);
  await expect(suggestions(page).getByText("Blocked", { exact: true })).toHaveCount(5);
  expect(errors).toEqual([]);
});

for (const [id, name] of [
  ["hotel", /^Hotel/],
  ["mixed-use", /^Mixed-use/],
  ["serviced-apartment", /^Serviced apt/],
] as const) {
  test(`a ${id} share link survives a reload`, async ({ page }) => {
    const errors = watchErrors(page);
    await openInput(page, { ...preset("wide-road").input, buildingType: id });
    await expect(picker(page).getByRole("radio", { name })).toHaveAttribute("aria-checked", "true");
    const before = await readDesigns(page);
    await page.reload();
    await expect(page.getByRole("region", { name: "Concept designs" })).toBeVisible({ timeout: 20_000 });
    await expect(picker(page).getByRole("radio", { name })).toHaveAttribute("aria-checked", "true");
    expect((await readDesigns(page)).map((d) => d.floorArea)).toEqual(before.map((d) => d.floorArea));
    expect(errors).toEqual([]);
  });
}

test("a type picked in the UI lands in the address bar and survives a reload", async ({ page }) => {
  await openPreset(page, "wide-road");
  await picker(page).getByRole("radio", { name: /^Hotel/ }).click();
  expect(await typeInUrl(page)).toBe("hotel");
  await page.reload();
  await expect(picker(page).getByRole("radio", { name: /^Hotel/ })).toHaveAttribute("aria-checked", "true", { timeout: 20_000 });
});

test.describe("chat dock", () => {
  test("opens with suggestion cards, answers a card, and closes", async ({ page }) => {
    const errors = watchErrors(page);
    await openPreset(page, "wide-road");
    const launcher = page.getByRole("button", { name: "Ask about this plot" });
    // The chat is only built in when NEXT_PUBLIC_CHAT is 1 (the live build sets it; a plain local build does not).
    test.skip((await launcher.count()) === 0, "chat is not enabled in this build");
    await launcher.click();
    const dock = page.getByRole("region", { name: "Chat about this plot" });
    await expect(dock).toBeVisible();
    const cards = dock.locator("button:not([aria-label])");
    await expect.poll(() => cards.count()).toBeGreaterThanOrEqual(3);
    await cards.first().click();
    // A local answer (or the model's) appears as a message; the cards give way to follow-up chips.
    await expect(dock.locator("[aria-live=polite]")).not.toContainText("Ask why a limit applies", { timeout: 30_000 });
    await expect(dock.getByRole("button", { name: "Copy answer" }).first()).toBeVisible({ timeout: 30_000 });
    await dock.getByRole("button", { name: "Close chat" }).click();
    await expect(dock).toHaveCount(0);
    await expect(launcher).toBeVisible();
    // Without a model key the chat route answers 503 and the dock falls back to local answers; that is not a page error.
    expect(errors.filter((e) => !/status of 503/.test(e))).toEqual([]);
  });

  test("with no plot the dock asks for one", async ({ page }) => {
    await page.goto("/");
    const launcher = page.getByRole("button", { name: "Ask about this plot" });
    await expect(page.getByRole("button", { name: "Try a sample plot" })).toBeVisible();
    test.skip((await launcher.count()) === 0, "chat is not enabled in this build");
    await launcher.click();
    const dock = page.getByRole("region", { name: "Chat about this plot" });
    await expect(dock).toContainText("Draw your plot first");
    await expect(dock.getByPlaceholder("Draw a plot first")).toBeDisabled();
  });
});
