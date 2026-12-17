import { defineConfig } from "vitest/config";
import path from "node:path";

// Run with: pnpm exec vitest run --config evals/vitest.config.ts evals/build-dataset.ts
//           pnpm exec vitest run --config evals/vitest.config.ts evals/run.ts
export default defineConfig({
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "../src") } },
  test: { include: ["evals/build-dataset.ts", "evals/run.ts"], environment: "node", testTimeout: 1_800_000 },
});
