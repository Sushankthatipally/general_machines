import { defineConfig } from "@playwright/test";

const port = Number(process.env.E2E_PORT ?? 3100);

export default defineConfig({
  testDir: "tests/e2e",
  timeout: 60_000,
  use: { baseURL: process.env.SMOKE_URL ?? `http://localhost:${port}`, viewport: { width: 1440, height: 900 } },
  // With SMOKE_URL set (for example the live site), test that URL and start nothing locally.
  webServer: process.env.SMOKE_URL
    ? undefined
    : {
        command: `pnpm build && pnpm start -p ${port}`,
        port,
        reuseExistingServer: true,
        timeout: 240_000,
      },
});
