import next from "eslint-config-next";

const config = [
  { ignores: [".next/**", "node_modules/**", ".worktrees/**", ".pnpm-store/**", "scripts/**", "playwright-report/**", "test-results/**", "local-ai/**"] },
  ...next,
];

export default config;
