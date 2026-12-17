import { defineConfig } from "vitest/config";
import path from "node:path";

// Run with: pnpm exec vitest run --config evals/local/vitest.config.ts
export default defineConfig({
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "../../src") } },
  test: { include: ["evals/local/run-local.ts"], environment: "node", testTimeout: 3_600_000 },
});
