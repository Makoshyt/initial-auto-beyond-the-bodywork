import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const WEB = join(ROOT, "apps/web");

function read(path: string): string {
  return readFileSync(join(ROOT, path), "utf8");
}

interface NamedPlugin {
  name?: string;
}

describe("vite.config.ts (root)", () => {
  it("points root to apps/web, keeps caches in /tmp and loads React + Tailwind plugins", async () => {
    const configPath = join(ROOT, "vite.config.ts");
    const mod = (await import(configPath)) as { default: Record<string, unknown> };
    const config = mod.default;
    expect(config["root"]).toBe(WEB);
    expect(String(config["cacheDir"])).toMatch(/^\/tmp\//);
    const build = config["build"] as Record<string, unknown>;
    expect(build["outDir"]).toBe(join(ROOT, "dist/web"));

    const plugins = (config["plugins"] as unknown[]).flat(Infinity) as NamedPlugin[];
    const names = plugins.map((p) => p?.name ?? "");
    expect(names.some((n) => /react/i.test(n))).toBe(true);
    expect(names.some((n) => /tailwind/i.test(n))).toBe(true);
  });

  it("is used by the web scripts", () => {
    const pkg = JSON.parse(read("package.json")) as { scripts: Record<string, string> };
    expect(pkg.scripts["dev:web"]).toBe("vite");
    expect(pkg.scripts["build"]).toBe("tsc -b && vite build");
  });
});

describe("apps/web entry files", () => {
  it("index.html declares the language and loads src/main.tsx as a module", () => {
    const html = read("apps/web/index.html");
    expect(html).toMatch(/<html lang="en">/);
    expect(html).toContain('<script type="module" src="/src/main.tsx"></script>');
    expect(html).toContain('<div id="root"></div>');
  });

  it("styles.css uses Tailwind CSS v4 limited to apps/web", () => {
    const css = read("apps/web/src/styles.css");
    expect(css).toMatch(/@import "tailwindcss" source\("\.\.\/"\);/);
    expect(css).toContain("@theme");
  });

  it("main.tsx mounts the router with the shared route table", () => {
    const main = read("apps/web/src/main.tsx");
    expect(main).toContain('import "./styles.css"');
    expect(main).toContain("createBrowserRouter(routes)");
  });
});

describe("route table code splitting", () => {
  const source = read("apps/web/src/routes.tsx");

  it.each(["LandingPage", "GaragePage", "VehiclePage", "ExplorePage", "AboutPage"])(
    "%s is loaded with React.lazy (separate chunk)",
    (page) => {
      expect(source).toContain(`lazy(() => import("./pages/${page}.js"))`);
      expect(source).not.toMatch(new RegExp(`^import .*pages/${page}`, "m"));
    },
  );

  it.each(['path: "garage"', 'path: "garage/:vehicleId"', 'path: "explore/:vehicleId"', 'path: "about"', 'path: "*"', "index: true"])(
    "declares %s",
    (entry) => {
      expect(source).toContain(entry);
    },
  );

  it.each([
    "apps/web/src/main.tsx",
    "apps/web/src/routes.tsx",
    "apps/web/src/components/AppLayout.tsx",
    "apps/web/src/components/ui/Header.tsx",
    "apps/web/src/components/ui/NavigationLink.tsx",
    "apps/web/src/components/ui/Footer.tsx",
    "apps/web/src/components/ui/Button.tsx",
    "apps/web/src/pages/LandingPage.tsx",
    "apps/web/src/components/hero/HeroIllustration.tsx",
    "apps/web/src/pages/NotFoundPage.tsx",
  ])("%s (landing chunk) does not import three.js", (file) => {
    const text = read(file);
    expect(text).not.toMatch(/from\s+["'](three|@react-three\/[^"']+)["']/);
    expect(text).not.toMatch(/import\(\s*["'](three|@react-three\/[^"']+)["']\s*\)/);
  });
});
