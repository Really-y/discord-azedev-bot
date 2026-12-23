import { defineConfig } from "vitest/config";

/** Runs the built bot against a local mock Discord: `npm run test:e2e`. */
export default defineConfig({
  test: {
    include: ["tests/e2e/**/*.e2e.ts"],
    testTimeout: 30_000,
    hookTimeout: 60_000,
    // The steps form one story, so a failure makes the later ones meaningless.
    bail: 1,
  },
});
