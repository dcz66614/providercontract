import { defineConfig } from "@playwright/test";

// P040 ProviderContract — Playwright config (T010).
// Tests only ever target loopback (127.0.0.1) — never a real provider.
// The webServer starts the Vite dev server on 127.0.0.1:5173; the
// browser is the Playwright-managed Chromium from the local cache.
export default defineConfig({
  testDir: "./tests-e2e",
  timeout: 30_000,
  retries: 0,
  workers: 1,
  reporter: "list",
  use: {
    baseURL: "http://127.0.0.1:5173",
    trace: "off",
  },
  webServer: {
    command: "npm run dev",
    url: "http://127.0.0.1:5173",
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
