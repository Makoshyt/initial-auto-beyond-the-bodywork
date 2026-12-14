import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { IVF_VERSION } from "../packages/ivf/src/index.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

function readJson(path: string): Record<string, unknown> {
  return JSON.parse(readFileSync(join(ROOT, path), "utf8")) as Record<string, unknown>;
}

const SKIPPED_DIRS = new Set(["node_modules", ".git", ".db", ".tsbuild", "dist"]);

function findFiles(dir: string, name: string, found: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      if (!SKIPPED_DIRS.has(entry)) findFiles(full, name, found);
    } else if (entry === name) {
      found.push(relative(ROOT, full));
    }
  }
  return found;
}

describe("monorepo structure", () => {
  it.each(["apps/web", "apps/api", "packages/ivf", "packages/ivf-examples", "docs", "tests"])(
    "has folder %s",
    (folder) => {
      expect(statSync(join(ROOT, folder)).isDirectory()).toBe(true);
    },
  );

  it.each([".gitignore", ".editorconfig", "LICENSE", "README.md", "tsconfig.base.json", "tsconfig.json"])(
    "has root file %s",
    (file) => {
      expect(existsSync(join(ROOT, file))).toBe(true);
    },
  );

  it("has exactly one package.json (at the root)", () => {
    expect(findFiles(ROOT, "package.json")).toEqual(["package.json"]);
  });

  it("LICENSE is MIT", () => {
    expect(readFileSync(join(ROOT, "LICENSE"), "utf8")).toMatch(/^MIT License/);
  });
});

describe("root package.json", () => {
  const pkg = readJson("package.json");
  const scripts = pkg["scripts"] as Record<string, string>;

  it("is an ES module package without workspaces", () => {
    expect(pkg["type"]).toBe("module");
    expect(pkg).not.toHaveProperty("workspaces");
    expect(pkg["license"]).toBe("MIT");
  });

  it("declares the required scripts", () => {
    for (const name of ["dev:web", "dev:api", "build", "test", "typecheck", "ivf:validate"]) {
      expect(scripts, `missing script ${name}`).toHaveProperty(name);
    }
    expect(scripts["test"]).toBe("vitest run");
    expect(scripts["typecheck"]).toBe("tsc -b");
  });

  it("pins exact dependency versions (no ranges, URLs, git or file specs)", () => {
    const all = {
      ...(pkg["dependencies"] as Record<string, string>),
      ...(pkg["devDependencies"] as Record<string, string>),
    };
    for (const [name, version] of Object.entries(all)) {
      expect(version, name).toMatch(/^\d+\.\d+\.\d+$/);
    }
  });

  it("does not use blocked packages", () => {
    const names = Object.keys({
      ...(pkg["dependencies"] as Record<string, string>),
      ...(pkg["devDependencies"] as Record<string, string>),
    });
    for (const blocked of ["prisma", "@prisma/client"]) {
      expect(names).not.toContain(blocked);
    }
  });
});

describe("TypeScript configuration", () => {
  it("enables strict mode in tsconfig.base.json", () => {
    const base = readJson("tsconfig.base.json");
    const options = base["compilerOptions"] as Record<string, unknown>;
    expect(options["strict"]).toBe(true);
    expect(options["composite"]).toBe(true);
  });

  it("references one project per folder, each extending the base config", () => {
    const solution = readJson("tsconfig.json");
    const refs = (solution["references"] as { path: string }[]).map((r) => r.path.replace(/^\.\//, ""));
    expect(refs).toEqual(expect.arrayContaining(["packages/ivf", "apps/api", "apps/web", "tests"]));
    for (const ref of refs) {
      const cfg = readJson(join(ref, "tsconfig.json"));
      expect(String(cfg["extends"])).toMatch(/tsconfig\.base\.json$/);
    }
  });
});

describe("IVF package entry", () => {
  it("exposes the specification version 0.1", () => {
    expect(IVF_VERSION).toBe("0.1");
  });
});
