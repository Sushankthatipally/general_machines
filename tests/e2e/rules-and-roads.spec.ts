import { expect, test } from "@playwright/test";
import { legalLimit, notices, openPreset, openTab, readDesigns, answerArea, chooseType, setRoadWidth, roadInput, watchErrors } from "./helpers";

const rule = (page: import("@playwright/test").Page, name: string) => page.locator("li[id^=rule-]").filter({ hasText: name });

// A low-rise plot: on a high-rise plot the 6 m clearance already beats the side setback, so the switch changes nothing there.
test("switching off the side setback shows the ignored banner and grows the legal limit", async ({ page }) => {
  const errors = watchErrors(page);
  await openPreset(page, "narrow-soi");
  const before = await legalLimit(page);
  await expect(page.getByText(/rules? ignored/)).toHaveCount(0);

  await openTab(page, /^Rules/);
  await page.getByRole("switch", { name: "Apply Side and rear setback" }).click();
  await expect(page.getByText("1 rule ignored: results are not a legal envelope")).toBeVisible();
  await expect(rule(page, "Side and rear setback")).toContainText("Ignored");
  await expect.poll(() => legalLimit(page)).toBeGreaterThan(before);

  await page.getByRole("button", { name: "Turn every rule back on" }).click();
  await expect(page.getByText(/rules? ignored/)).toHaveCount(0);
  await expect.poll(() => legalLimit(page)).toBe(before);
  expect(errors).toEqual([]);
});

test("a switched-off rule appears in the Checks tab under 'Switched off by you'", async ({ page }) => {
  await openPreset(page, "narrow-soi");
  await openTab(page, /^Rules/);
  await page.getByRole("switch", { name: "Apply Side and rear setback" }).click();
  const checks = await openTab(page, /^Checks/);
  await expect(checks.locator("h3#checks-ignored-h")).toContainText("Switched off by you");
});

test("road width 8 m: high-rise gone, heights under 23 m", async ({ page }) => {
  await openPreset(page, "wide-road");
  expect((await readDesigns(page))[0].line).toContain("high-rise");
  await setRoadWidth(page, "8");
  await expect.poll(async () => (await readDesigns(page))[0].line).not.toContain("high-rise");
  for (const d of await readDesigns(page)) expect(d.heightM).toBeLessThan(23);
});

for (const value of ["0", "8", "12.5", "500", "", "-5", "1e2"]) {
  test(`road width ${JSON.stringify(value)}: no crash, no console errors`, async ({ page }) => {
    const errors = watchErrors(page);
    await openPreset(page, "wide-road");
    await setRoadWidth(page, value);
    await page.waitForTimeout(600);
    const body = await page.locator("body").innerText();
    expect(body).not.toMatch(/Application error|Unhandled|NaN|Infinity|undefined|This page couldn/);
    const hasAnswer = (await page.getByRole("heading", { name: "You can build about" }).count()) > 0;
    const msgs = (await notices(page)).join(" | ");
    expect(hasAnswer || msgs.length > 0).toBe(true);
    if (value === "" || value === "0") expect(msgs).toMatch(/road width/i);
    if (value === "500" && hasAnswer) expect(Number.isFinite(await answerArea(page))).toBe(true);
    expect(errors).toEqual([]);
  });
}

test("unmarking the road edge asks to pick the road", async ({ page }) => {
  const errors = watchErrors(page);
  await openPreset(page, "wide-road");
  await page.getByRole("list", { name: "Road frontage" }).getByRole("button", { name: "Edit" }).click();
  await page.getByRole("button", { name: "Not a road edge" }).click();
  await expect(page.getByText("Pick the road your plot faces").first()).toBeVisible();
  await expect(page.getByRole("region", { name: "Concept designs" })).toBeVisible();
  expect(errors).toEqual([]);
});

test("rule toggles survive a type switch", async ({ page }) => {
  await openPreset(page, "wide-road");
  await openTab(page, /^Rules/);
  await page.getByRole("switch", { name: "Apply Side and rear setback" }).click();
  await chooseType(page, "Office");
  await chooseType(page, "Condo");
  await expect(page.getByText("1 rule ignored: results are not a legal envelope")).toBeVisible();
});

test("road width field shows the width entered", async ({ page }) => {
  await openPreset(page, "wide-road");
  await setRoadWidth(page, "21");
  await expect(roadInput(page)).toHaveValue("21");
  await expect(page.getByRole("list", { name: "Road frontage" })).toContainText("21 m wide".replace("21 m wide", "21"));
});
