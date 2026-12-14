import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

const EXCLUDE = ["**/node_modules/**", "**/dist/**", "**/.tsbuild/**"];

// node_modules is read-only in CI/sandbox: keep every cache in /tmp.
// One runner, two projects: "node" (IVF package, API, cross-cutting tests)
// and "web" (React frontend, jsdom + @testing-library/jest-dom).
export default defineConfig({
  cacheDir: "/tmp/vitest",
  test: {
    watch: false,
    // Tests never touch the network; keep failures fast and explicit.
    testTimeout: 10_000,
    projects: [
      {
        extends: true,
        test: {
          name: "node",
          environment: "node",
          include: [
            "tests/**/*.test.ts",
            "packages/**/*.test.ts",
            "apps/api/**/*.test.ts",
          ],
          exclude: EXCLUDE,
        },
      },
      {
        extends: true,
        plugins: [react()],
        test: {
          name: "web",
          environment: "jsdom",
          include: ["apps/web/**/*.test.{ts,tsx}"],
          exclude: EXCLUDE,
          setupFiles: ["./tests/setup/dom.ts"],
        },
      },
    ],
  },
});
