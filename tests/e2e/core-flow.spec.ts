import { expect, test } from "@playwright/test";
import { answerArea, answerLine, chooseType, legalLimit, openSample, openTab, plotArea, readDesigns, settled, typeTrigger, watchErrors } from "./helpers";

test("sample plot: the answer, two designs with Fits or Fails, checks, floor table and FAR add up", async ({ page }) => {
  const errors = watchErrors(page);
  await openSample(page);

  // The answer card.
  await expect(page.getByRole("heading", { name: "You can build about" })).toBeVisible();
  expect(await answerArea(page)).toBeGreaterThan(0);
  expect(await answerLine(page)).toMatch(/\d+ floors?, [\d.,]+ m tall/);

  const designs = await readDesigns(page);
  expect(designs.length).toBeGreaterThanOrEqual(2);
  for (const d of designs) {
    expect(d.floorArea).toBeGreaterThan(0);
    expect(d.floors).toBeGreaterThan(0);
    expect(d.name.length).toBeGreaterThan(0);
  }
  await expect(page.getByRole("region", { name: "Concept designs" }).locator("section[aria-label=Designs]")).toContainText(/Fits|Fails/);

  // Nothing above the legal limit.
  const legal = await legalLimit(page);
  for (const d of designs) expect(d.floorArea).toBeLessThanOrEqual(legal + 1);

  // Checks tab: rows in groups, with a status word.
  const checks = await openTab(page, /^Checks/);
  const rows = checks.locator("section[aria-labelledby^=checks-] li");
  expect(await rows.count()).toBeGreaterThanOrEqual(5);
  await expect(rows.first()).toContainText(/Pass|Fail|Ignored|Check/);
  await expect(checks.locator("h3#checks-decided-h")).toContainText(/Pass or fail \(\d+\)/);

  // Floor table: rows add up to the total, FAR is total over plot area, for each design.
  const area = await plotArea(page);
  const buttons = page.getByRole("region", { name: "Concept designs" }).locator("section[aria-label=Designs] button[aria-pressed]");
  for (let i = 0; i < (await buttons.count()); i++) {
    await buttons.nth(i).click();
    const panel = await openTab(page, /^Checks/);
    const toggle = panel.getByRole("button", { name: /Floor areas/ });
    if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
    const table = panel.locator("section", { has: page.getByRole("button", { name: /Floor areas/ }) });
    const rowsText = await table.locator("tbody tr td:last-child").allInnerTexts();
    const sum = rowsText.reduce((s, t) => s + Number(t.replace(/,/g, "")), 0);
    const total = Number((await settled(table.locator("tfoot td:last-child"))).replace(/,/g, ""));
    expect(total).toBe(sum);
    // The answer card rolls its digits, so read it until it agrees rather than once.
    await expect.poll(async () => Math.abs(total - (await answerArea(page))), { timeout: 10_000 }).toBeLessThanOrEqual(1);
    const far = Number((await table.innerText()).match(/is FAR ([\d.]+)/)![1]);
    expect(Math.abs(far - total / area)).toBeLessThan(0.02);
    await expect(table.getByText(/The engine reported/)).toHaveCount(0);
  }
  expect(errors).toEqual([]);
});

test("changing the building type changes the answer without a reload", async ({ page }) => {
  const errors = watchErrors(page);
  await openSample(page);
  const before = await answerLine(page);
  await chooseType(page, "Office");
  await expect(typeTrigger(page)).toHaveAttribute("aria-label", /^Building type: Office/);
  await expect.poll(() => answerLine(page)).not.toBe(before);
  await expect(page.locator("section[aria-labelledby=answer-h]")).toContainText("office");
  expect(errors).toEqual([]);
});
