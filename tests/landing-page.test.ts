import { existsSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/*
 * Phase E2 acceptance: the "/" route renders without three.js.
 * Walks the static import graph of the landing chunk (LandingPage.tsx and every
 * local module it reaches) and checks that no module imports three, @react-three/*
 * or any viewer module, and that the chunk has no dynamic import that could pull them in.
 */

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const LANDING = join(ROOT, "apps/web/src/pages/LandingPage.tsx");

const IMPORT_RE = /(?:import|export)\s+(?:type\s+)?(?:[^'"]*?\sfrom\s+)?["']([^"']+)["']/g;
const DYNAMIC_IMPORT_RE = /import\(\s*["']([^"']+)["']\s*\)/g;

function resolveLocal(from: string, specifier: string): string | undefined {
  const base = resolve(dirname(from), specifier);
  const candidates = [
    base,
    base.replace(/\.js$/, ".tsx"),
    base.replace(/\.js$/, ".ts"),
    `${base}.tsx`,
    `${base}.ts`,
    join(base, "index.ts"),
    join(base, "index.tsx"),
  ];
  return candidates.find((c) => existsSync(c) && /\.(tsx?|json|css|svg)$/.test(c));
}

interface Graph {
  files: string[];
  packages: Set<string>;
  dynamic: string[];
  missing: string[];
}

function landingGraph(entry: string): Graph {
  const seen = new Set<string>();
  const packages = new Set<string>();
  const dynamic: string[] = [];
  const missing: string[] = [];
  const queue = [entry];
  while (queue.length > 0) {
    const file = queue.pop() as string;
    if (seen.has(file)) continue;
    seen.add(file);
    if (!/\.tsx?$/.test(file)) continue;
    const source = readFileSync(file, "utf8");
    for (const match of source.matchAll(DYNAMIC_IMPORT_RE)) dynamic.push(`${relative(ROOT, file)} -> ${match[1]}`);
    for (const match of source.matchAll(IMPORT_RE)) {
      const specifier = match[1] ?? "";
      if (specifier.startsWith(".")) {
        const target = resolveLocal(file, specifier);
        if (target) queue.push(target);
        else missing.push(`${relative(ROOT, file)} -> ${specifier}`);
      } else {
        packages.add(specifier);
      }
    }
  }
  return { files: [...seen].map((f) => relative(ROOT, f)).sort(), packages, dynamic, missing };
}

describe("landing chunk import graph", () => {
  const graph = landingGraph(LANDING);

  it("reaches the landing dependencies (sanity check of the walker)", () => {
    expect(graph.files).toContain("apps/web/src/pages/LandingPage.tsx");
    expect(graph.files).toContain("apps/web/src/components/hero/HeroIllustration.tsx");
    expect(graph.files).toContain("apps/web/src/components/ui/Button.tsx");
    expect(graph.packages.has("react-i18next")).toBe(true);
    expect(graph.missing).toEqual([]);
  });

  it("does not import three.js or React Three Fiber/Drei", () => {
    const forbidden = [...graph.packages].filter((p) => p === "three" || p.startsWith("three/") || p.startsWith("@react-three/"));
    expect(forbidden).toEqual([]);
  });

  it("does not reach the viewer or the explore page", () => {
    const viewer = graph.files.filter((f) => /viewer|explore/i.test(f));
    expect(viewer).toEqual([]);
  });

  it("has no dynamic imports that could pull 3D code into the landing", () => {
    expect(graph.dynamic).toEqual([]);
  });
});
