import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { render, screen } from "@testing-library/react";
import axe from "axe-core";
import { I18nextProvider } from "react-i18next";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { contrastRatio, palette, WCAG } from "../../design/tokens.js";
import { createI18n, type SupportedLanguage } from "../../i18n/index.js";
import { routes } from "../../routes.js";
import {
  HERO_ASPECT_CLASS,
  HERO_BODY_PATH,
  HERO_ENGINE_BAY,
  HERO_GROUND_Y,
  HERO_HEIGHT,
  HERO_VIEWBOX,
  HERO_WHEEL_RADIUS,
  HERO_WHEELS,
  HERO_WIDTH,
  HeroIllustration,
} from "./HeroIllustration.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "../../../../..");

function renderHero(language: SupportedLanguage = "en") {
  const instance = createI18n(language, { syncDocumentLanguage: false });
  return render(
    <I18nextProvider i18n={instance}>
      <HeroIllustration className="block h-auto w-full" />
    </I18nextProvider>,
  );
}

describe("HeroIllustration (inline SVG)", () => {
  it("has a fixed intrinsic size (width, height, viewBox, aspect-ratio) for zero layout shift", () => {
    renderHero();
    const svg = screen.getByTestId("hero-illustration");
    expect(svg.tagName.toLowerCase()).toBe("svg");
    expect(svg).toHaveAttribute("viewBox", HERO_VIEWBOX);
    expect(svg).toHaveAttribute("width", String(HERO_WIDTH));
    expect(svg).toHaveAttribute("height", String(HERO_HEIGHT));
    expect(HERO_VIEWBOX).toBe(`0 0 ${HERO_WIDTH} ${HERO_HEIGHT}`);
    expect(svg).toHaveClass(HERO_ASPECT_CLASS, "h-auto", "max-w-full", "block", "w-full");
    const [w, h] = /aspect-\[(\d+)\/(\d+)\]/.exec(HERO_ASPECT_CLASS)?.slice(1).map(Number) ?? [];
    expect((w ?? 0) / (h ?? 1)).toBe(HERO_WIDTH / HERO_HEIGHT);
  });

  it.each([
    ["en", "Side silhouette of the demonstration vehicle", /not an exact replica/],
    ["pt-BR", "Silhueta lateral do veículo demonstrativo", /não uma réplica exata/],
  ] as const)("is an accessible image with a localized name and description (%s)", (language, name, desc) => {
    renderHero(language);
    const img = screen.getByRole("img", { name });
    expect(img).toHaveAccessibleDescription(desc);
  });

  it("is self-contained and declarative: no scripts, external references, raster images or text", () => {
    const { container } = renderHero();
    const markup = container.innerHTML;
    expect(markup).not.toMatch(/<(script|foreignObject|image|use|style|text|a)\b/i);
    expect(markup).not.toMatch(/\s(href|xlink:href|src)\s*=/i);
    expect(markup).not.toMatch(/\son\w+\s*=/i);
    expect(markup.replace('xmlns="http://www.w3.org/2000/svg"', "")).not.toMatch(/https?:|data:|javascript:/i);
  });

  it("shows no numeric dimensions (no unverified measurements presented as data)", () => {
    const { container } = renderHero();
    const svg = container.querySelector("svg");
    const visibleText = [...(svg?.childNodes ?? [])]
      .filter((node) => !["title", "desc"].includes(node.nodeName.toLowerCase()))
      .map((node) => node.textContent ?? "")
      .join("");
    expect(visibleText.trim()).toBe("");
  });

  it("keeps the geometry coherent: wheels sit on the ground line, everything inside the viewBox", () => {
    for (const wheel of HERO_WHEELS) {
      expect(wheel.cy + HERO_WHEEL_RADIUS).toBe(HERO_GROUND_Y);
    }
    const numbers = [...HERO_BODY_PATH.matchAll(/-?\d+(\.\d+)?/g)].map((m) => Number(m[0]));
    expect(numbers.length).toBeGreaterThan(20);
    expect(Math.min(...numbers)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...numbers)).toBeLessThanOrEqual(HERO_WIDTH);
    expect(HERO_ENGINE_BAY.x + HERO_ENGINE_BAY.width).toBeLessThan(HERO_WHEELS[1].cx);
    // Body outline is closed and the car faces left (engine bay at the front).
    expect(HERO_BODY_PATH.endsWith("Z")).toBe(true);
    expect(HERO_ENGINE_BAY.x).toBeLessThan(HERO_WHEELS[0].cx);
  });

  it("uses only design-token colors with non-text contrast on the carbon background", () => {
    const { container } = renderHero();
    const colors = new Set(
      [...container.querySelectorAll("[fill], [stroke]")]
        .flatMap((el) => [el.getAttribute("fill"), el.getAttribute("stroke")])
        .filter((c): c is string => c !== null && c !== "none"),
    );
    const allowed = new Set<string>(Object.values(palette));
    for (const color of colors) expect(allowed.has(color), color).toBe(true);
    // Lines that carry the drawing must be visible against the page background.
    for (const color of [palette.editorial, palette.metal, palette.signal]) {
      expect(contrastRatio(color, palette.carbon)).toBeGreaterThanOrEqual(WCAG.NON_TEXT);
    }
  });

  it("does not import three.js or the 3D viewer", () => {
    const source = readFileSync(join(HERE, "HeroIllustration.tsx"), "utf8");
    expect(source).not.toMatch(/from\s+["'](three|@react-three\/[^"']+)["']/);
    expect(source).not.toMatch(/import\(/);
    expect(source).not.toMatch(/from\s+["'][^"']*viewer[^"']*["']/i);
  });
});

describe("landing hero", () => {
  it("renders the hero figure with the visible demonstration caption", async () => {
    const router = createMemoryRouter(routes, { initialEntries: ["/"] });
    render(<RouterProvider router={router} />);
    await screen.findByRole("heading", { level: 1, name: "Beyond the Bodywork" });
    const img = screen.getByRole("img", { name: "Side silhouette of the demonstration vehicle" });
    const figure = img.closest("figure");
    expect(figure).not.toBeNull();
    expect(figure).toHaveTextContent(/Demonstration illustration — original line art, not a photograph or an exact replica\./);
    expect(document.querySelector("canvas")).toBeNull();

    const results = await axe.run(document.body, {
      resultTypes: ["violations"],
      rules: { "color-contrast": { enabled: false } },
    });
    const serious = results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
    expect(serious.map((v) => v.id)).toEqual([]);
  });

  it("is registered in CREDITS.md as original MIT work", () => {
    const credits = readFileSync(join(ROOT, "CREDITS.md"), "utf8");
    expect(credits).toContain("apps/web/src/components/hero/HeroIllustration.tsx");
    expect(credits).toMatch(/Hero illustration.*MIT/);
  });
});
