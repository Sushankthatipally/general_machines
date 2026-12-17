import { expect, test, type ConsoleMessage } from "@playwright/test";

// Smoke test for a running build. Set SMOKE_URL to point it at the live site.
if (process.env.SMOKE_URL) test.use({ baseURL: process.env.SMOKE_URL });

test("health endpoint answers", async ({ request }) => {
  const res = await request.get("/api/health");
  expect(res.status()).toBe(200);
  expect(await res.json()).toEqual({ ok: true });
});

test("sample plot shows two concept designs with no console errors", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (msg: ConsoleMessage) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("pageerror", (err) => errors.push(err.message));

  await page.goto("/");
  await page.getByRole("button", { name: "Try a sample plot" }).first().click();

  const designs = page.getByRole("region", { name: "Concept designs" });
  await expect(designs).toBeVisible();
  const cards = designs.getByRole("button").filter({ hasNotText: "For comparison" });
  await expect(cards.first()).toBeVisible();
  expect(await cards.count()).toBeGreaterThanOrEqual(2);

  expect(errors).toEqual([]);
});
