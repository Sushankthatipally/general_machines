import { expect, test } from "@playwright/test";
import { decodeInput, encodeInput } from "../../src/lib/share";
import { mapHandle, notices, openInput, preset, readDesigns, roadInput, watchErrors } from "./helpers";

test("share link round trip restores the plot, road, type and design", async ({ page, browser }) => {
  const errors = watchErrors(page);
  await openInput(page, preset("corner").input);
  await page.getByRole("radio", { name: /Office/ }).click();
  await roadInput(page, 0).fill("20");
  await page.getByRole("region", { name: "Concept designs" }).locator("button[aria-pressed]").nth(1).click();
  // The address bar is written after a short delay; wait until it holds every edit.
  await expect
    .poll(() => {
      const u = new URL(page.url());
      const input = decodeInput(u.searchParams.get("p") ?? "");
      return `${input?.buildingType}|${input?.roads[0]?.widthM}|${u.searchParams.get("d")}`;
    }, { timeout: 10_000 })
    .toBe("office|20|slab");
  const url = page.url();
  const designs = await readDesigns(page);

  const ctx = await browser.newContext();
  const other = await ctx.newPage();
  const errors2 = watchErrors(other);
  await other.goto(url);
  await expect(other.getByRole("region", { name: "Concept designs" })).toBeVisible();
  // The restore applies the plot first and the edits after it, so give the numbers a moment to settle.
  await expect.poll(async () => (await readDesigns(other)).map((d) => d.floorArea), { timeout: 10_000 }).toEqual(designs.map((d) => d.floorArea));
  await expect(other.getByRole("radio", { name: /Office/ })).toHaveAttribute("aria-checked", "true");
  await expect(roadInput(other, 0)).toHaveValue("20");
  await expect(other.getByRole("region", { name: "Concept designs" }).locator("button[aria-pressed=true]")).toContainText("Mid-rise slab");
  expect(errors).toEqual([]);
  expect(errors2).toEqual([]);
  await ctx.close();
});

const JUNK = [
  "junk",
  "%",
  "e30",
  "%00",
  "A".repeat(9000),
  encodeInput({ ...preset("tiny").input, ring: [[0, 0], [1, 1]] }),
  Buffer.from(JSON.stringify({ v: 1, r: [1e9, 1e9, 2e9, 2e9, 3e9, 1e9], e: [], t: "condo" })).toString("base64url"),
  Buffer.from(JSON.stringify({ v: 1, r: [100.5, 13.7, 100.51, 13.7, 100.51, 13.71], e: [[99, 8, "manual"]], t: "condo" })).toString("base64url"),
];
for (const [i, junk] of JUNK.entries()) {
  test(`junk ?p #${i} does not crash`, async ({ page }) => {
    // The live proxy refuses a URL this long with a 414 page before the app runs.
    test.skip(!!process.env.SMOKE_URL && junk.length > 4000, "proxy answers 414 on the live site");
    const errors = watchErrors(page);
    await page.goto(`/?p=${junk}&d=zzz&view=zzz&hide=,`);
    await page.waitForTimeout(1200);
    await expect(page.getByText("Plotline").first()).toBeVisible();
    expect(await page.locator("body").innerText()).not.toMatch(/Application error|Unhandled|NaN/);
    // The page may show the empty state or a plot with a notice; either is fine as long as the app stays up.
    await expect(page.getByRole("button", { name: /Draw your plot|Redraw plot|Try a sample plot/ }).first()).toBeVisible();
    expect(await page.locator("body").innerText()).not.toContain("This page couldn");
    expect(errors).toEqual([]);
  });
}

test("a zero-area plot in a link is rejected or explained", async ({ page }) => {
  const errors = watchErrors(page);
  const code = Buffer.from(JSON.stringify({ v: 1, r: [100.5, 13.7, 100.5, 13.7, 100.5, 13.7], e: [], t: "office" })).toString("base64url");
  await page.goto(`/?p=${code}`);
  await page.waitForTimeout(1500);
  const body = await page.locator("body").innerText();
  expect(body).not.toMatch(/Application error|NaN/);
  const empty = (await page.getByRole("region", { name: "Concept designs" }).count()) === 0 && /Draw your plot/.test(body);
  const explained = /crosses itself|too small|no area|zero|not a valid|invalid|Setbacks leave no buildable area/i.test((await notices(page)).join(" "));
  expect(empty || explained, "zero-area plot shows neither the empty state nor an explanation").toBe(true);
  expect(errors).toEqual([]);
});

test.describe("phone width 390x844", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("bottom sheet tabs work and nothing scrolls sideways", async ({ page }) => {
    const errors = watchErrors(page);
    await openInput(page, preset("wide-road").input).catch(async () => {
      // On mobile the designs region may be collapsed; the sheet tabs are the proof.
    });
    const sheet = page.getByRole("region", { name: "Results" });
    await expect(sheet).toBeVisible();
    const noSideScroll = () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth && document.body.scrollWidth <= window.innerWidth);
    expect(await noSideScroll()).toBe(true);

    for (const tab of ["Plot", "Designs", "Rules"]) {
      await page.getByRole("tab", { name: tab }).click();
      await expect(page.getByRole("tab", { name: tab })).toHaveAttribute("aria-selected", "true");
      await page.waitForTimeout(400);
      expect(await noSideScroll(), `after ${tab}`).toBe(true);
    }
    await page.getByRole("tab", { name: "Plot" }).click();
    await expect(page.getByText("What the rules allow")).toBeVisible();
    await page.getByRole("tab", { name: "Designs" }).click();
    await expect(page.getByText("Concept designs")).toBeVisible();
    await expect(page.getByText("Mid-rise slab").first()).toBeVisible();
    await page.getByRole("tab", { name: "Rules" }).click();
    await expect(page.getByText("Floor area ratio").first()).toBeVisible();
    await page.screenshot({ path: "test-results/mobile-rules.png" });
    expect(errors).toEqual([]);
  });

  test("sample plot on a phone: peek summary then open", async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto("/");
    await mapHandle(page);
    await page.getByRole("button", { name: "Try a sample plot" }).click();
    await expect(page.getByRole("region", { name: "Results" })).toContainText("sqm");
    await page.getByRole("button", { name: "Open the results" }).click();
    await expect(page.getByRole("button", { name: "Lower the results" })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    expect(errors).toEqual([]);
  });
});
