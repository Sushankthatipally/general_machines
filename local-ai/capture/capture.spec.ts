/**
 * Saves a Map 3D capture of the sample plot for each building type, the input for the local
 * img2img step. Reads the map canvas itself, so no page UI is in the picture.
 */
import { test, expect } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { mapHandle, openInput, openSample } from "../../tests/e2e/helpers";
import { decodeInput } from "../../src/lib/share";
import type { BuildingTypeId } from "../../src/lib/types";

const OUT = path.resolve(import.meta.dirname, "../inputs");
const TYPES: BuildingTypeId[] = ["condo", "hotel", "office"];

for (const type of TYPES) {
  test(`capture ${type}`, async ({ page }) => {
    await openSample(page);
    await expect.poll(() => new URL(page.url()).searchParams.get("p"), { timeout: 10_000 }).toBeTruthy();
    const input = decodeInput(new URL(page.url()).searchParams.get("p")!)!;
    await openInput(page, { ...input, buildingType: type });
    await mapHandle(page);
    const ring = input.ring;
    const lng = ring.reduce((s, p) => s + p[0], 0) / ring.length;
    const lat = ring.reduce((s, p) => s + p[1], 0) / ring.length;
    await page.evaluate(([lng, lat]) => {
      const m = (window as unknown as { __map: { jumpTo(o: object): void } }).__map;
      m.jumpTo({ center: [lng, lat], zoom: 18.7, pitch: 58, bearing: -28 });
    }, [lng, lat]);
    await page.waitForFunction(() => (window as unknown as { __map: { loaded(): boolean } }).__map.loaded(), undefined, { timeout: 30_000 });
    await page.waitForTimeout(2500);
    const url = await page.evaluate(() => {
      const m = (window as unknown as { __map: { triggerRepaint(): void; getCanvas(): HTMLCanvasElement } }).__map;
      return m.getCanvas().toDataURL("image/png");
    });
    mkdirSync(OUT, { recursive: true });
    writeFileSync(path.join(OUT, `${type}.png`), Buffer.from(url.split(",")[1], "base64"));
  });
}
