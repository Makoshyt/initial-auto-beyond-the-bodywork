import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

/**
 * Vite configuration for the web app (apps/web).
 * Lives at the repository root (single package.json, D8) and points `root`
 * to apps/web. Tests use vitest.config.ts, which takes precedence for Vitest.
 */
const webRoot = fileURLToPath(new URL("./apps/web", import.meta.url));
const outDir = fileURLToPath(new URL("./dist/web", import.meta.url));

export default defineConfig({
  root: webRoot,
  // node_modules is read-only: keep the dependency pre-bundle cache in /tmp.
  cacheDir: "/tmp/vite-initial-auto",
  publicDir: "public",
  plugins: [react(), tailwindcss()],
  build: {
    outDir,
    emptyOutDir: true,
    sourcemap: true,
    target: "es2022",
  },
  server: {
    host: "127.0.0.1",
    port: 5173,
    strictPort: true,
  },
  preview: {
    host: "127.0.0.1",
    port: 4173,
    strictPort: true,
  },
});
