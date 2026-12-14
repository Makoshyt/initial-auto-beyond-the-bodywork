import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  contrastLevel,
  contrastPairs,
  contrastRatio,
  durations,
  GRID_COLUMNS,
  palette,
  relativeLuminance,
  roles,
  WCAG,
} from "./tokens.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../../../..");
const read = (path: string) => readFileSync(join(ROOT, path), "utf8");

const css = read("apps/web/src/styles.css");
const doc = read("docs/pt-BR/03-design-system.md");

const LEVEL_RANK = { FAIL: 0, AA_LARGE: 1, AA: 2, AAA: 3 } as const;

function kebab(name: string): string {
  return name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
}

describe("contrast math (WCAG 2.x)", () => {
  it("matches the reference extremes", () => {
    expect(relativeLuminance("#000000")).toBe(0);
    expect(relativeLuminance("#ffffff")).toBeCloseTo(1, 10);
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 10);
    expect(contrastRatio("#ffffff", "#000000")).toBeCloseTo(21, 10);
    expect(contrastRatio("#777777", "#777777")).toBe(1);
  });

  it("matches a known value (#767676 on white ≈ 4.54:1)", () => {
    expect(contrastRatio("#767676", "#ffffff")).toBeCloseTo(4.54, 2);
  });

  it("classifies ratios by threshold", () => {
    expect(contrastLevel(7)).toBe("AAA");
    expect(contrastLevel(4.5)).toBe("AA");
    expect(contrastLevel(3)).toBe("AA_LARGE");
    expect(contrastLevel(2.99)).toBe("FAIL");
  });

  it("rejects invalid colors", () => {
    expect(() => relativeLuminance("red")).toThrow(/Invalid hex/);
  });
});

describe("palette required by the specification", () => {
  it.each([
    ["carbon", "#0a0a0a"],
    ["graphite", "#141414"],
    ["editorial", "#f4f4f0"],
    ["signal", "#e32636"],
    ["metal", "#8a8f98"],
  ] as const)("%s = %s", (name, hex) => {
    expect(palette[name]).toBe(hex);
  });
});

describe("styles.css @theme stays in sync with tokens.ts", () => {
  it("uses @theme static", () => {
    expect(css).toMatch(/@theme static \{/);
  });

  it.each(Object.entries(palette))("declares --color-%s", (name, hex) => {
    expect(css).toContain(`--color-${kebab(name)}: ${hex};`);
  });

  it.each(Object.entries(roles))("maps role --color-%s to its primitive", (role, primitive) => {
    expect(css).toContain(`--color-${role}: var(--color-${kebab(primitive)});`);
  });

  it.each(Object.entries(durations))("declares --duration-%s", (name, ms) => {
    expect(css).toContain(`--duration-${name}: ${ms}ms;`);
  });

  it("zeroes motion durations under prefers-reduced-motion", () => {
    const reduced = css.slice(css.indexOf("@media (prefers-reduced-motion: reduce)"));
    for (const name of Object.keys(durations)) {
      expect(reduced).toContain(`--duration-${name}: 0ms;`);
    }
  });

  it("declares a fluid type scale with clamp() in rem + vw", () => {
    const steps = ["caption", "body", "lead", "title", "headline", "display", "hero"];
    for (const step of steps) {
      expect(css).toMatch(
        new RegExp(`--text-${step}: clamp\\([\\d.]+rem, [\\d.]+rem \\+ [\\d.]+vw, [\\d.]+rem\\);`),
      );
      expect(css).toMatch(new RegExp(`--text-${step}--line-height: [\\d.]+;`));
    }
  });

  it("declares a 12-column editorial grid", () => {
    expect(GRID_COLUMNS).toBe(12);
    expect(css).toContain(`--grid-columns: ${GRID_COLUMNS};`);
    expect(css).toMatch(/@utility grid-editorial \{[^}]*repeat\(var\(--grid-columns\)/);
  });

  it("declares spacing tokens and a visible focus style", () => {
    for (const token of ["--spacing:", "--spacing-gutter:", "--spacing-block:", "--spacing-section:"]) {
      expect(css).toContain(token);
    }
    expect(css).toMatch(/:focus-visible \{\s*outline: var\(--focus-ring-width\) solid var\(--color-focus\);/);
  });

  it("uses the self-hosted fonts", () => {
    expect(css).toContain('--font-display: "Archivo Variable"');
    expect(css).toContain('--font-mono: "JetBrains Mono"');
    expect(css).toMatch(/font-stretch: \d+%;/);
  });
});

describe("self-hosted fonts", () => {
  const main = read("apps/web/src/main.tsx");

  it.each([
    "@fontsource-variable/archivo/wdth.css",
    "@fontsource/jetbrains-mono/400.css",
    "@fontsource/jetbrains-mono/700.css",
  ])("main.tsx imports %s with font-display: swap", (spec) => {
    expect(main).toContain(`import "${spec}";`);
    const fontCss = read(`node_modules/${spec}`);
    const faces = fontCss.match(/@font-face/g) ?? [];
    const swaps = fontCss.match(/font-display: swap;/g) ?? [];
    expect(faces.length).toBeGreaterThan(0);
    expect(swaps.length).toBe(faces.length);
    expect(fontCss).not.toMatch(/url\(\s*["']?https?:/);
  });

  it("the Archivo file exposes the width axis", () => {
    expect(read("node_modules/@fontsource-variable/archivo/wdth.css")).toMatch(/font-stretch: \d+% \d+%;/);
  });
});

describe("contrast pairs", () => {
  it.each(contrastPairs.map((p) => [p.foreground, p.background, p] as const))(
    "%s on %s meets its approved level",
    (_fg, _bg, pair) => {
      const ratio = contrastRatio(palette[pair.foreground], palette[pair.background]);
      const level = contrastLevel(ratio);
      if (pair.approvedFor === "FAIL") {
        expect(level).toBe("FAIL");
      } else {
        expect(LEVEL_RANK[level]).toBeGreaterThanOrEqual(LEVEL_RANK[pair.approvedFor]);
      }
    },
  );

  it("text roles used for normal-size text reach AA on both dark surfaces", () => {
    for (const fg of [roles.paper, roles.muted, roles.accent] as const) {
      for (const bg of [roles.ink, roles.panel] as const) {
        expect(contrastRatio(palette[fg], palette[bg])).toBeGreaterThanOrEqual(WCAG.AA);
      }
    }
  });

  it("focus ring reaches 3:1 against both dark surfaces (WCAG 1.4.11)", () => {
    for (const bg of [roles.ink, roles.panel] as const) {
      expect(contrastRatio(palette[roles.focus], palette[bg])).toBeGreaterThanOrEqual(WCAG.NON_TEXT);
    }
  });

  it.each(contrastPairs.map((p) => [p.foreground, p.background, p] as const))(
    "the doc lists %s on %s with the computed ratio",
    (_fg, _bg, pair) => {
      const fg = kebab(pair.foreground);
      const bg = kebab(pair.background);
      const row = doc
        .split("\n")
        .find((line) => line.startsWith(`| \`${fg}\` | \`${bg}\` |`));
      expect(row, `row for ${fg} on ${bg}`).toBeDefined();
      const documented = Number(/\| ([\d.]+):1 \|/.exec(row ?? "")?.[1]);
      const computed = contrastRatio(palette[pair.foreground], palette[pair.background]);
      expect(Math.abs(documented - computed)).toBeLessThanOrEqual(0.01);
    },
  );
});
