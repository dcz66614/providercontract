import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// P040 ProviderContract — Vite config (T010: React matrix UI).
// The dev server binds loopback only (127.0.0.1) — never 0.0.0.0
// (PROJECT_BOOK.md §12). No remote fonts, CDN or third-party scripts.
export default defineConfig({
  plugins: [react()],
  server: {
    host: "127.0.0.1",
    port: 5173,
    strictPort: true,
  },
  build: {
    outDir: "dist-web",
    emptyOutDir: true,
  },
});
