/** "How it works" on the vehicle page and in the explorer (no WebGL), in en and pt-BR. */
import { act, render, screen, within } from "@testing-library/react";
import axe from "axe-core";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import manifestJson from "../../../../../packages/ivf-examples/ae86-demo/vehicle.ivf.json";
import type { IvfManifest } from "../../../../../packages/ivf/src/index.js";
import { i18n } from "../../i18n/index.js";
import { routes } from "../../routes.js";
import { useExplorerStore } from "../explorer/store";
import { HowItWorksSection } from "./HowItWorksSection";

vi.mock("../explorer/webgl", () => ({ detectWebGL: () => false }));

const manifest = manifestJson as unknown as IvfManifest;
const PATHS = ["/garage/ae86-demo", "/explore/ae86-demo"];

async function renderSection(path: string, title = "How it works") {
  render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: [path] })} />);
  return screen.findByRole("region", { name: title });
}

beforeEach(() => {
  window.localStorage.clear();
  useExplorerStore.getState().reset();
});

afterEach(async () => {
  await act(async () => {
    await i18n.changeLanguage("en");
  });
});

describe("HowItWorksSection", () => {
  it.each(PATHS)("explains the cycle, the valvetrain and the components at %s", async (path) => {
    const section = await renderSection(path);
    expect(within(section).getByRole("heading", { level: 3, name: "The four-stroke Otto cycle" })).toBeInTheDocument();
    expect(within(section).getByRole("heading", { level: 3, name: "DOHC with 16 valves" })).toBeInTheDocument();

    const strokes = within(within(section).getByRole("list", { name: "The four strokes, in order" })).getAllByRole("listitem");
    expect(strokes.map((li) => li.querySelector("strong")?.textContent)).toEqual([
      "Intake.",
      "Compression.",
      "Power.",
      "Exhaust.",
    ]);

    const parts = within(section).getByTestId("how-it-works-parts");
    expect(within(parts).getByText("Piston 1, Piston 2, Piston 3, Piston 4")).toBeInTheDocument();
    for (const component of manifest.components.filter((c) => c.system === "engine")) {
      expect(within(parts).getByText(component.function.en)).toBeInTheDocument();
    }
  });

  it.each(PATHS)("marks everything as not verified and links each citation to a listed reference at %s", async (path) => {
    const section = await renderSection(path);
    const items = section.querySelectorAll("[data-topic], dd");
    expect(items.length).toBeGreaterThan(2);
    for (const item of items) {
      expect(within(item as HTMLElement).getByText("Not verified")).toHaveAttribute("data-status", "unverified");
      expect(within(item as HTMLElement).getAllByRole("link").length).toBeGreaterThan(0);
    }
    expect(section.querySelector('[data-status="verified"]')).toBeNull();
    for (const link of within(section).getAllByRole("link")) {
      const target = document.getElementById(link.getAttribute("href")!.slice(1));
      expect(target).toHaveTextContent(link.textContent!);
    }
  });

  it.each(PATHS)("is translated to pt-BR and has no serious axe violations at %s", async (path) => {
    await act(async () => {
      await i18n.changeLanguage("pt-BR");
    });
    const section = await renderSection(path, "Como funciona");
    expect(within(section).getByRole("heading", { level: 3, name: "O ciclo Otto de quatro tempos" })).toBeInTheDocument();
    expect(within(section).getByRole("heading", { level: 3, name: "DOHC de 16 válvulas" })).toBeInTheDocument();
    expect(within(section).getByText("Abriga os cilindros e sustenta o virabrequim.")).toBeInTheDocument();
    expect(within(section).getAllByText("Não verificado").length).toBeGreaterThan(2);

    const results = await axe.run(document.body, {
      resultTypes: ["violations"],
      rules: { "color-contrast": { enabled: false } },
    });
    const serious = results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
    expect(serious.map((v) => v.id)).toEqual([]);
  });

  it("says so when the content has no source", () => {
    render(<HowItWorksSection manifest={{ ...manifest, references: [] }} variant="panel" />);
    const section = screen.getByRole("region", { name: "How it works" });
    expect(within(section).getAllByText("No source cited").length).toBeGreaterThan(2);
    expect(within(section).queryByRole("link")).toBeNull();
    expect(within(section).queryByRole("list", { name: "References cited in this section" })).toBeNull();
  });

  it("without engine content, shows an empty state on the page and nothing in the explorer", () => {
    const empty = { ...manifest, specs: [], animations: [], components: [] };
    const { rerender } = render(<HowItWorksSection manifest={empty} variant="page" />);
    expect(screen.getByText("The package declares no engine content to explain.")).toBeInTheDocument();
    rerender(<HowItWorksSection manifest={empty} variant="panel" />);
    expect(screen.queryByTestId("how-it-works")).toBeNull();
  });
});
