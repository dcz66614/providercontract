import { defineConfig } from "vitest/config";

// P040 ProviderContract — Vitest config (T010).
// Playwright page tests live in tests-e2e/ and must not be picked up
// by `npm test` (they need a browser + dev server, not the unit runner).
// Everything else keeps Vitest's defaults.
export default defineConfig({
  test: {
    exclude: ["**/node_modules/**", "**/dist/**", "tests-e2e/**"],
  },
});
