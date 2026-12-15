import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { contrastPairs, contrastRatio, palette, roles, WCAG, type PaletteName } from "../design/tokens.js";
import { i18n, LANGUAGE_STORAGE_KEY } from "../i18n/index.js";
import { routes } from "../routes.js";

/*
 * Acceptance tests of the landing (task "testes-landing", phase E2):
 * - h1 and CTA linking to /garage;
 * - the language selector changes texts, <title> and <html lang>;
 * - the skip link exists, is the first focusable element and targets <main>;
 * - axe-core reports no serious/critical violations (body and document level);
 * - normal-text token pairs reach 4.5:1, computed in code by an implementation
 *   independent from tokens.ts (cross-checked against it).
 *
 * Note: axe's color-contrast rule needs real layout and computed colors, which
 * jsdom does not provide, so contrast is verified by the unit tests below.
 */

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../../../..");

const AXE_OPTIONS: axe.RunOptions = {
  resultTypes: ["violations"],
  rules: { "color-contrast": { enabled: false } },
};

function seriousOrCritical(results: axe.AxeResults): string[] {
  return results.violations
    .filter((v) => v.impact === "serious" || v.impact === "critical")
    .map((v) => `${v.id}: ${v.help}`);
}

async function renderLanding() {
  const router = createMemoryRouter(routes, { initialEntries: ["/"] });
  render(<RouterProvider router={router} />);
  await screen.findByRole("heading", { level: 1 });
  return router;
}

beforeEach(async () => {
  window.localStorage.clear();
  await i18n.changeLanguage("en");
});

afterEach(async () => {
  window.localStorage.clear();
  await i18n.changeLanguage("en");
});

describe("landing: heading and call to action", () => {
  it("renders exactly one h1 and a CTA that links to /garage", async () => {
    await renderLanding();
    const headings = screen.getAllByRole("heading", { level: 1 });
    expect(headings).toHaveLength(1);
    expect(headings[0]).toHaveTextContent("Beyond the Bodywork");

    const main = screen.getByRole("main");
    expect(main).toContainElement(headings[0] ?? null);
    const cta = within(main).getByRole("link", { name: /Enter the garage/ });
    expect(cta).toHaveAttribute("href", "/garage");
  });

  it("the CTA navigates to the garage route", async () => {
    const user = userEvent.setup();
    const router = await renderLanding();
    await user.click(screen.getByRole("link", { name: /Enter the garage/ }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/garage"));
  });
});

describe("landing: language selector", () => {
  it("switches texts, <html lang> and document title to pt-BR and back", async () => {
    const user = userEvent.setup();
    await renderLanding();
    expect(document.documentElement.lang).toBe("en");
    await waitFor(() => expect(document.title).toBe("INITIAL AUTO — Beyond the Bodywork"));

    await user.selectOptions(screen.getByRole("combobox", { name: "Language" }), "pt-BR");

    expect(await screen.findByRole("heading", { level: 1, name: "Além da carroceria" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Entrar na garagem/ })).toHaveAttribute("href", "/garage");
    expect(screen.getByRole("link", { name: "Pular para o conteúdo" })).toBeInTheDocument();
    expect(screen.queryByText("Beyond the Bodywork")).toBeNull();
    expect(document.documentElement.lang).toBe("pt-BR");
    await waitFor(() => expect(document.title).toBe("INITIAL AUTO — Além da carroceria"));
    expect(window.localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe("pt-BR");

    await user.selectOptions(screen.getByRole("combobox", { name: "Idioma" }), "en");

    expect(await screen.findByRole("heading", { level: 1, name: "Beyond the Bodywork" })).toBeInTheDocument();
    expect(document.documentElement.lang).toBe("en");
    expect(window.localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe("en");
  });
});

describe("landing: skip link", () => {
  it("is the first focusable element and targets the main landmark", async () => {
    const user = userEvent.setup();
    await renderLanding();

    const skip = screen.getByRole("link", { name: "Skip to content" });
    expect(skip).toHaveAttribute("href", "#main");

    await user.tab();
    expect(skip).toHaveFocus();

    const target = document.getElementById("main");
    expect(target).not.toBeNull();
    expect(target).toBe(screen.getByRole("main"));
    // tabIndex -1 lets the skip target receive focus programmatically.
    expect(target).toHaveAttribute("tabindex", "-1");
  });
});

describe("landing: axe-core", () => {
  it.each(["en", "pt-BR"] as const)("has no serious or critical violations in %s", async (language) => {
    await i18n.changeLanguage(language);
    await renderLanding();
    expect(seriousOrCritical(await axe.run(document.body, AXE_OPTIONS))).toEqual([]);
  });

  it("passes the document-level rules (title and lang)", async () => {
    await renderLanding();
    await waitFor(() => expect(document.title).not.toBe(""));
    const results = await axe.run(document, {
      resultTypes: ["violations"],
      runOnly: { type: "rule", values: ["document-title", "html-has-lang", "html-lang-valid", "valid-lang"] },
    });
    expect(seriousOrCritical(results)).toEqual([]);
  });
});

/* ---------- Contrast of the design tokens (computed in code) ---------- */

/** Independent WCAG 2.x implementation (does not reuse tokens.ts). */
function luminance(hex: string): number {
  const match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!match) throw new Error(`bad hex ${hex}`);
  const [r, g, b] = match.slice(1, 4).map((h) => {
    const c = Number.parseInt(h, 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function ratio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

const NORMAL_TEXT_MIN = 4.5;

describe("design token contrast (normal text ≥ 4.5:1)", () => {
  it("the independent implementation matches reference values", () => {
    expect(ratio("#000000", "#ffffff")).toBeCloseTo(21, 6);
    expect(ratio("#767676", "#ffffff")).toBeCloseTo(4.54, 2);
    expect(WCAG.AA).toBe(NORMAL_TEXT_MIN);
  });

  const normalTextPairs = contrastPairs.filter((p) => p.approvedFor === "AA" || p.approvedFor === "AAA");

  it("there are pairs approved for normal text", () => {
    expect(normalTextPairs.length).toBeGreaterThanOrEqual(6);
  });

  it.each(normalTextPairs.map((p) => [p.foreground, p.background] as const))(
    "%s on %s reaches 4.5:1",
    (fg, bg) => {
      const computed = ratio(palette[fg], palette[bg]);
      expect(computed).toBeGreaterThanOrEqual(NORMAL_TEXT_MIN);
      // Cross-check with the implementation used by the app and the docs.
      expect(contrastRatio(palette[fg], palette[bg])).toBeCloseTo(computed, 10);
    },
  );

  it("every text role used by the landing reaches 4.5:1 on ink and panel", () => {
    const textRoles: PaletteName[] = [roles.paper, roles.muted, roles.accent];
    for (const fg of textRoles) {
      for (const bg of [roles.ink, roles.panel] as const) {
        expect(ratio(palette[fg], palette[bg]), `${fg} on ${bg}`).toBeGreaterThanOrEqual(NORMAL_TEXT_MIN);
      }
    }
    // Primary button label and the visible skip link.
    expect(ratio(palette[roles.ink], palette[roles.accent])).toBeGreaterThanOrEqual(NORMAL_TEXT_MIN);
    expect(ratio(palette[roles.ink], palette[roles.paper])).toBeGreaterThanOrEqual(NORMAL_TEXT_MIN);
  });

  it("pairs below 4.5:1 are never approved for normal text", () => {
    for (const pair of contrastPairs) {
      if (ratio(palette[pair.foreground], palette[pair.background]) < NORMAL_TEXT_MIN) {
        expect(["AA_LARGE", "FAIL"], `${pair.foreground} on ${pair.background}`).toContain(pair.approvedFor);
      }
    }
  });

  it("the colors checked here are the ones shipped in styles.css", () => {
    const css = readFileSync(join(ROOT, "apps/web/src/styles.css"), "utf8");
    for (const [name, hex] of Object.entries(palette)) {
      const kebab = name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
      expect(css).toContain(`--color-${kebab}: ${hex};`);
    }
  });
});
