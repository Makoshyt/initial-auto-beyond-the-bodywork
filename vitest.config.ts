import { defineConfig } from "vitest/config";

// node_modules is read-only in CI/sandbox: keep every cache in /tmp.
export default defineConfig({
  cacheDir: "/tmp/vitest",
  test: {
    environment: "node",
    include: [
      "tests/**/*.test.{ts,tsx}",
      "apps/**/*.test.{ts,tsx}",
      "packages/**/*.test.{ts,tsx}",
    ],
    exclude: ["**/node_modules/**", "**/dist/**", "**/.tsbuild/**"],
    watch: false,
  },
});
