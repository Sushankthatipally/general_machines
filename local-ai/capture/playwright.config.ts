import { defineConfig } from "@playwright/test";

// Uses an app already running on localhost:3005 (pnpm dev). Starts nothing.
export default defineConfig({
  testDir: ".",
  timeout: 120_000,
  use: { baseURL: process.env.APP_URL ?? "http://localhost:3005", viewport: { width: 1600, height: 1000 } },
});
