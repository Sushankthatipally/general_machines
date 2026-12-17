import { expect, test } from "@playwright/test";
import { chooseType, measureFrames, mapHandle, openSample, readDesigns, ringFromUrl, roadInput, screenPoint, setRoadWidth, watchErrors } from "./helpers";

test("rapid corner drags and road width edits for 10 seconds: no console errors, no freeze", async ({ page }) => {
  test.setTimeout(90_000);
  const errors = watchErrors(page);
  await openSample(page);
  await mapHandle(page);
  await page.waitForTimeout(2500);
  const ring = await ringFromUrl(page);
  const v = await screenPoint(page, ring[2]);
  await setRoadWidth(page, "12"); // opens the field once, so the loop below can just fill it

  const stats = await measureFrames(page, async () => {
    const end = Date.now() + 10_000;
    let i = 0;
    await page.mouse.move(v.x, v.y);
    await page.mouse.down();
    while (Date.now() < end) {
      i++;
      const a = (i / 8) % (2 * Math.PI);
      await page.mouse.move(v.x + Math.cos(a) * 40, v.y + Math.sin(a) * 40);
      if (i % 10 === 0) await roadInput(page).fill(String(6 + (i % 30)));
    }
    await page.mouse.up();
  });
  console.log("frame stats", JSON.stringify(stats));
  test.info().annotations.push({ type: "frames", description: JSON.stringify(stats) });
  expect(errors).toEqual([]);
  // Headless Chrome draws the 3D map in software, so frame times here are worse than on a real GPU.
  // Dragging a corner on the production build stalls for 200 to 600 ms a few times in 10 s; this only fails on a long freeze.
  expect(stats.max, `longest frame: ${JSON.stringify(stats)}`).toBeLessThan(1500);
  expect((await readDesigns(page)).length).toBeGreaterThanOrEqual(2);
});

test("rapid toggles of building type, design and rules for 10 seconds", async ({ page }) => {
  test.setTimeout(90_000);
  const errors = watchErrors(page);
  await openSample(page);
  const stats = await measureFrames(page, async () => {
    const end = Date.now() + 10_000;
    let i = 0;
    while (Date.now() < end) {
      i++;
      await chooseType(page, i % 2 ? "Office" : "Condo");
      await page.getByRole("region", { name: "Concept designs" }).locator("section[aria-label=Designs] button[aria-pressed]").nth(i % 2).click();
      if (i % 3 === 0) await page.getByRole("switch", { name: "Show the legal limit" }).click({ timeout: 2000 }).catch(() => {});
    }
  });
  console.log("frame stats", JSON.stringify(stats));
  expect(errors).toEqual([]);
  // Run with --workers=1 for a clean count; other tests running at the same time add stalls of their own.
  // Each type switch also re-runs the engine for the five-type picker, so this is the heavier of the two loops.
  test.info().annotations.push({ type: "frames", description: JSON.stringify(stats) });
  // The count is only meaningful with nothing else running: E2E_PERF=1 pnpm exec playwright test stress --workers=1.
  if (process.env.E2E_PERF) expect(stats.over200, `frames over 200 ms: ${JSON.stringify(stats)}`).toBeLessThanOrEqual(5);
  expect(stats.max, `longest frame: ${JSON.stringify(stats)}`).toBeLessThan(3000);
});
