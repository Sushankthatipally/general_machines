import { expect, test } from "@playwright/test";
import { headline, headlineNum, notices, openPreset, readCards, roadInput, watchErrors } from "./helpers";

// A low-rise plot: on a high-rise plot the 6 m clearance already beats the side setback, so the switch changes nothing there.
test("switching off the side setback shows the ignored banner and grows the envelope", async ({ page }) => {
  const errors = watchErrors(page);
  await openPreset(page, "narrow-soi");
  const before = await readCards(page);
  const ref = before.find((c) => c.reference)!;
  await expect(page.getByText(/rules? ignored/)).toHaveCount(0);

  await page.getByRole("switch", { name: "Apply Side and rear setback" }).click();
  await expect(page.getByText("1 rule ignored: results are not a legal envelope")).toBeVisible();
  await expect(page.locator("li[id^=rule-]").filter({ hasText: "Side and rear setback" })).toContainText("Ignored");

  await expect.poll(async () => (await readCards(page)).find((c) => c.reference)!.floorArea).toBeGreaterThan(ref.floorArea);

  await page.getByRole("button", { name: "Turn every rule back on" }).click();
  await expect(page.getByText(/rules? ignored/)).toHaveCount(0);
  await expect.poll(async () => (await readCards(page)).find((c) => c.reference)!.floorArea).toBe(ref.floorArea);
  expect(errors).toEqual([]);
});

test("road width 8 m: high-rise gone, heights under 23 m", async ({ page }) => {
  await openPreset(page, "wide-road");
  expect(await headline(page, "Building size")).toBe("High-rise");
  await roadInput(page).fill("8");
  await expect.poll(() => headline(page, "Building size")).toBe("Low-rise");
  expect(await headlineNum(page, "Max height")).toBeLessThanOrEqual(23);
  for (const c of await readCards(page)) expect(c.heightM).toBeLessThan(23);
});

for (const value of ["0", "8", "12.5", "500", "", "-5", "1e2"]) {
  test(`road width ${JSON.stringify(value)}: no crash, no console errors`, async ({ page }) => {
    const errors = watchErrors(page);
    await openPreset(page, "wide-road");
    await roadInput(page).fill(value);
    await page.waitForTimeout(600);
    const body = await page.locator("body").innerText();
    expect(body).not.toMatch(/Application error|Unhandled|NaN|Infinity|undefined/);
    // Either results stay visible, or a notice explains what is missing.
    const hasDesigns = (await page.getByRole("region", { name: "Concept designs" }).count()) > 0;
    const msgs = (await notices(page)).join(" | ");
    expect(hasDesigns || msgs.length > 0).toBe(true);
    if (value === "" || value === "0") expect(msgs).toMatch(/road width/i);
    if (value === "500") {
      for (const c of await readCards(page)) expect(Number.isFinite(c.heightM)).toBe(true);
    }
    expect(errors).toEqual([]);
  });
}

test("unmarking the road edge asks to pick the road", async ({ page }) => {
  const errors = watchErrors(page);
  await openPreset(page, "wide-road");
  await page.getByRole("button", { name: /Unmark edge 1 as a road/ }).click();
  await expect(page.getByText("Pick the road your plot faces").first()).toBeVisible();
  await expect(page.getByRole("region", { name: "Concept designs" })).toBeVisible();
  expect(errors).toEqual([]);
});

test("switching building type and back keeps rule toggles", async ({ page }) => {
  await openPreset(page, "wide-road");
  await page.getByRole("switch", { name: "Apply Side and rear setback" }).click();
  await page.getByRole("radio", { name: /Office/ }).click();
  await page.getByRole("radio", { name: /Condo/ }).click();
  await expect(page.getByText("1 rule ignored: results are not a legal envelope")).toBeVisible();
});
