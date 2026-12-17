import { expect, test } from "@playwright/test";
import { headlineNum, openSample, readCards, readDesigns, watchErrors } from "./helpers";

test("sample plot: two designs with pass counts, checklist, floor table and FAR add up", async ({ page }) => {
  const errors = watchErrors(page);
  await openSample(page);

  const designs = await readDesigns(page);
  expect(designs.length).toBeGreaterThanOrEqual(2);
  for (const d of designs) {
    expect(d.pass).not.toBeNull();
    expect(d.total).toBeGreaterThan(0);
    expect(d.pass).toBeLessThanOrEqual(d.total!);
    expect(d.floorArea).toBeGreaterThan(0);
    expect(d.floors).toBeGreaterThan(0);
  }

  // Checklist rows for the selected design.
  const checklist = page.locator("section[aria-labelledby=checks-h] li");
  expect(await checklist.count()).toBeGreaterThanOrEqual(5);
  await expect(checklist.first()).toContainText(/Pass|Fail|Ignored|Needs input|Not checked|Check/);

  // Plot area from the left panel (sqm).
  const plotArea = Number((await page.locator("section[aria-labelledby=plot-h] p.font-heading").innerText()).replace(/[^0-9]/g, ""));
  expect(plotArea).toBeGreaterThan(1000);

  // Floor table: rows add up to the total, and FAR is total over plot area, for every card.
  const cards = await readCards(page);
  for (let i = 0; i < cards.length; i++) {
    await page.getByRole("region", { name: "Concept designs" }).locator("button[aria-pressed]").nth(i).click();
    const table = page.locator("section", { has: page.getByRole("button", { name: /Floor areas/ }) });
    await table.getByRole("button", { name: /Floor areas/ }).click();
    const rows = await table.locator("tbody tr td:last-child").allInnerTexts();
    const sum = rows.reduce((s, t) => s + Number(t.replace(/,/g, "")), 0);
    const total = Number((await table.locator("tfoot td:last-child").innerText()).replace(/,/g, ""));
    expect(total).toBe(sum);
    expect(Math.abs(total - cards[i].floorArea)).toBeLessThanOrEqual(1);
    // Card FAR is shown to 2 decimals, so allow half a unit of rounding.
    expect(Math.abs(cards[i].far - total / plotArea)).toBeLessThan(0.02);
    expect(rows.length).toBe(cards[i].floors);
    // The engine-mismatch warning must not appear.
    await expect(table.getByText(/The engine reported/)).toHaveCount(0);
  }

  // Headline never exceeds the legal maximum.
  const max = await headlineNum(page, "Max floor area");
  for (const d of designs) expect(d.floorArea).toBeLessThanOrEqual(max + 1);

  expect(errors).toEqual([]);
});

test("changing building type to office changes the designs without a reload", async ({ page }) => {
  const errors = watchErrors(page);
  await openSample(page);
  const before = await readDesigns(page);
  await page.getByRole("radio", { name: /Office/ }).click();
  await expect(page.getByRole("radio", { name: /Office/ })).toHaveAttribute("aria-checked", "true");
  await expect(page.getByText("Office size by road width").first()).toBeVisible();
  const after = await readDesigns(page);
  expect(after.map((d) => d.floorArea)).not.toEqual(before.map((d) => d.floorArea));
  expect(errors).toEqual([]);
});
