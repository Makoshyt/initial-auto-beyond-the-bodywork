import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { render, screen, within } from "@testing-library/react";
import axe from "axe-core";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { afterEach, describe, expect, it } from "vitest";
import { i18n } from "../i18n/index.js";
import { routes } from "../routes.js";
import { IVF_POINTS, IVF_SNIPPET, MACHINE_HIGHLIGHTS } from "./LandingPage.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "../../../..");
const SOURCE = readFileSync(join(HERE, "LandingPage.tsx"), "utf8");

async function renderLanding() {
  const router = createMemoryRouter(routes, { initialEntries: ["/"] });
  render(<RouterProvider router={router} />);
  await screen.findByRole("heading", { level: 1 });
  return router;
}

afterEach(async () => {
  await i18n.changeLanguage("en");
});

describe("landing page (en)", () => {
  it("renders the editorial hero with slogan, CTA and secondary link", async () => {
    await renderLanding();
    expect(screen.getByRole("heading", { level: 1, name: "Beyond the Bodywork" })).toBeInTheDocument();
    const cta = screen.getByRole("link", { name: "Enter the garage" });
    expect(cta).toHaveAttribute("href", "/garage");
    expect(screen.getByRole("link", { name: "How the format works" })).toHaveAttribute("href", "#landing-ivf");
    expect(document.getElementById("landing-ivf")).not.toBeNull();
    expect(screen.getByRole("img", { name: "Side silhouette of the demonstration vehicle" })).toBeInTheDocument();
  });

  it("has the 'Inside the machine' section with qualitative highlights (no numbers)", async () => {
    await renderLanding();
    const section = screen.getByRole("region", { name: "Inside the machine" });
    const items = within(section).getAllByRole("listitem");
    expect(items).toHaveLength(MACHINE_HIGHLIGHTS.length);
    expect(within(section).getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual([
      "Exploded view",
      "Four-stroke cycle",
      "Part by part",
      "Sourced data",
    ]);
    expect(section).toHaveTextContent(/educational animation, not a physics simulation/);
    expect(section).toHaveTextContent(/not an exact replica/);
    // No metrics or unverified specs presented as data (power, torque, weight, rpm...).
    expect(section.textContent).not.toMatch(/\d+\s*(hp|cv|kw|nm|kg|rpm|fps|%)/i);
  });

  it("has the open format / open source section", async () => {
    await renderLanding();
    const section = screen.getByRole("region", { name: "Open format, open source" });
    expect(within(section).getAllByRole("heading", { level: 3 })).toHaveLength(IVF_POINTS.length);
    expect(section).toHaveTextContent(/INITIAL Vehicle Format \(IVF\)/);
    expect(section).toHaveTextContent(/MIT/);
    expect(within(section).getByRole("link", { name: "Read about the project" })).toHaveAttribute("href", "/about");
    expect(section.querySelector("pre code")?.textContent).toBe(IVF_SNIPPET);
  });

  it("the snippet is an excerpt of the real example manifest", () => {
    const manifest = JSON.parse(
      readFileSync(join(ROOT, "packages/ivf-examples/ae86-demo/vehicle.ivf.json"), "utf8"),
    ) as { ivfVersion: string; id: string; specs: { key: string; value: unknown; status: string }[] };
    expect(IVF_SNIPPET).toContain(`"ivfVersion": "${manifest.ivfVersion}"`);
    expect(IVF_SNIPPET).toContain(`"id": "${manifest.id}"`);
    const spec = manifest.specs.find((s) => s.key === "engine.code");
    expect(spec).toBeDefined();
    expect(IVF_SNIPPET).toContain(
      `{ "key": "engine.code", "value": "${String(spec?.value)}", "status": "${spec?.status}" }`,
    );
  });

  it("keeps the footer with credits and the demonstration notice, and never renders a canvas", async () => {
    await renderLanding();
    const footer = screen.getByRole("contentinfo");
    expect(within(footer).getByRole("heading", { level: 2, name: "Credits and licenses" })).toBeInTheDocument();
    expect(footer).toHaveTextContent(/demonstrative, not an exact replica/);
    expect(document.querySelector("canvas")).toBeNull();
  });

  it("has a valid heading outline and no serious or critical axe violations", async () => {
    await renderLanding();
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    const results = await axe.run(document.body, {
      resultTypes: ["violations"],
      rules: { "color-contrast": { enabled: false } },
    });
    const serious = results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
    expect(serious.map((v) => v.id)).toEqual([]);
  });
});

describe("landing page (pt-BR)", () => {
  it("translates every section", async () => {
    await i18n.changeLanguage("pt-BR");
    await renderLanding();
    expect(screen.getByRole("heading", { level: 1, name: "Além da carroceria" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Entrar na garagem" })).toHaveAttribute("href", "/garage");
    expect(screen.getByRole("link", { name: "Como o formato funciona" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Por dentro da máquina" })).toHaveTextContent(
      /animação educacional, não uma simulação física/,
    );
    expect(screen.getByRole("region", { name: "Formato aberto, código aberto" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Leia sobre o projeto" })).toHaveAttribute("href", "/about");

    const results = await axe.run(document.body, {
      resultTypes: ["violations"],
      rules: { "color-contrast": { enabled: false } },
    });
    expect(results.violations.filter((v) => v.impact === "serious" || v.impact === "critical")).toEqual([]);
  });
});

describe("landing micro-interactions", () => {
  /** Class tokens found in string and template literals of the source. */
  function classTokens(source: string): string[] {
    const literals = [...source.matchAll(/"([^"\n]*)"|`([^`]*)`/g)].map((m) => m[1] ?? m[2] ?? "");
    return literals.flatMap((text) => text.split(/\s+/)).filter(Boolean);
  }

  const MOTION = /^-?(transition|animate-|translate-|scale-|rotate-|duration-|ease-|delay-)/;
  const motionTokens = classTokens(SOURCE).filter((token) => MOTION.test(token.split(":").pop() ?? ""));

  it("exist (cards lift, arrows nudge)", () => {
    expect(motionTokens.length).toBeGreaterThan(4);
  });

  it("are all disabled under prefers-reduced-motion (motion-safe: variant)", () => {
    for (const token of motionTokens) expect(token, token).toMatch(/^motion-safe:/);
  });

  it("animate only transform or opacity", () => {
    const transitions = motionTokens.map((t) => t.split(":").pop() ?? "").filter((t) => t.startsWith("transition"));
    expect(transitions.length).toBeGreaterThan(0);
    for (const t of transitions) expect(["transition-transform", "transition-opacity"], t).toContain(t);
    expect(motionTokens.some((t) => /animate-/.test(t))).toBe(false);
    expect(SOURCE).not.toMatch(/style=\{\{[^}]*(transition|animation)/);
  });
});
