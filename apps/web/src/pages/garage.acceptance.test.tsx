/**
 * Acceptance tests of phase E4 (garage, technical sheet, part panel and non-WebGL fallback):
 *  - the garage lists only valid packages; an invalid fixture package is ignored and the
 *    rejection is reported on the console;
 *  - the technical sheet shows unit, source and a "Not verified" badge for unverified values;
 *  - the part panel shows the mechanical relations and navigates to the related part;
 *  - without WebGL (mocked at the browser API level) the explorer renders the fallback with
 *    every component and the educational panel;
 *  - axe-core finds no serious or critical violations on /garage, /garage/:id and the fallback.
 */
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { createMemoryRouter, MemoryRouter, RouterProvider } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import manifestJson from "../../../../packages/ivf-examples/ae86-demo/vehicle.ivf.json";
import type { IvfManifest } from "../../../../packages/ivf/src/index.js";
import { StaticIvfRepository } from "../data/staticIvfRepository";
import type { VehicleRepository } from "../data/vehicleRepository";
import { VehicleRepositoryProvider } from "../data/VehicleRepositoryContext";
import { useExplorerStore } from "../features/explorer/store";
import { i18n } from "../i18n/index.js";
import { routes } from "../routes.js";
import brokenFixture from "./__fixtures__/broken-demo.ivf.json";
import GaragePage from "./GaragePage";

/* eslint-disable @typescript-eslint/no-explicit-any */
const viewer = vi.hoisted(() => ({ renders: 0 }));

// The real viewer would pull three.js; the fallback must never render it.
vi.mock("../features/explorer/viewer/LazyViewer", async () => {
  const React = await import("react");
  return {
    LazyViewer: () => {
      viewer.renders += 1;
      return React.createElement("div", { "data-testid": "viewer" });
    },
  };
});

const manifest = manifestJson as unknown as IvfManifest;
const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const NAME_EN = "Toyota AE86 Sprinter Trueno 4A-GE (demonstration)";
const NAME_PT = "Toyota AE86 Sprinter Trueno 4A-GE (demonstração)";
const component = (id: string) => manifest.components.find((c) => c.id === id)!;

async function seriousViolations() {
  const results = await axe.run(document.body, {
    resultTypes: ["violations"],
    rules: { "color-contrast": { enabled: false } },
  });
  return results.violations
    .filter((v) => v.impact === "serious" || v.impact === "critical")
    .map((v) => `${v.id}: ${v.help}`);
}

function renderRoute(path: string, repository?: VehicleRepository) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  const tree = <RouterProvider router={router} />;
  render(repository ? <VehicleRepositoryProvider repository={repository}>{tree}</VehicleRepositoryProvider> : tree);
  return router;
}

/** Simulates a browser that exposes the WebGL API but cannot create a context. */
function mockNoWebGL() {
  Object.defineProperty(window, "WebGLRenderingContext", { value: function WebGLRenderingContext() {}, configurable: true });
  return vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(() => null);
}

const invalidPackageCalls = (spy: ReturnType<typeof vi.spyOn>, id: string) =>
  spy.mock.calls.filter((args: unknown[]) => typeof args[0] === "string" && args[0].includes(`"${id}"`));

beforeEach(() => {
  viewer.renders = 0;
  window.localStorage.clear();
  useExplorerStore.getState().reset();
});

afterEach(async () => {
  vi.restoreAllMocks();
  delete (window as any).WebGLRenderingContext;
  useExplorerStore.getState().reset();
  await act(async () => {
    await i18n.changeLanguage("en");
  });
});

describe("Garage: only valid packages", () => {
  it("shows only the AE86 demonstration with the bundled packages", async () => {
    renderRoute("/garage");
    const list = await screen.findByRole("list", { name: "Available vehicles" });
    const items = within(list).getAllByRole("listitem");
    expect(items.map((li) => li.getAttribute("data-vehicle-id"))).toEqual(["ae86-demo"]);
    expect(within(items[0]!).getByRole("link", { name: NAME_EN })).toHaveAttribute("href", "/garage/ae86-demo");
    expect(items[0]).toHaveTextContent("Demonstration geometry — not an exact replica");
  });

  it("ignores the invalid fixture package and reports it on the console", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const repository = new StaticIvfRepository({ "ae86-demo": clone(manifestJson), "broken-demo": clone(brokenFixture) });
    render(
      <VehicleRepositoryProvider repository={repository}>
        <MemoryRouter initialEntries={["/garage"]}>
          <GaragePage />
        </MemoryRouter>
      </VehicleRepositoryProvider>,
    );

    const list = await screen.findByRole("list", { name: "Available vehicles" });
    expect(within(list).getAllByRole("listitem").map((li) => li.getAttribute("data-vehicle-id"))).toEqual(["ae86-demo"]);
    expect(screen.getByText("1 vehicle available")).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent("broken-demo");
    expect(document.body).not.toHaveTextContent("Broken demo package");

    const calls = invalidPackageCalls(consoleError, "broken-demo");
    expect(calls).toHaveLength(1);
    expect(calls[0]![0]).toContain("is invalid and was ignored");
    // The validator errors are logged (paths + messages), never the manifest itself.
    const details = calls[0]![1] as string[];
    expect(Array.isArray(details)).toBe(true);
    expect(details.length).toBeGreaterThan(0);
    expect(JSON.stringify(calls[0])).not.toContain("Broken demo package");
    // The valid package is never reported.
    expect(invalidPackageCalls(consoleError, "ae86-demo")).toHaveLength(0);
  });

  it("rejects a hostile package (external asset URL) and reports it once even when listed again", async () => {
    const onInvalid = vi.fn();
    const hostile = clone(manifestJson) as any;
    hostile.id = "hostile-demo";
    hostile.assets[0].path = "https://example.invalid/model.glb";
    const repository = new StaticIvfRepository({ "ae86-demo": clone(manifestJson), "hostile-demo": hostile }, onInvalid);

    expect((await repository.listVehicles()).map((v) => v.id)).toEqual(["ae86-demo"]);
    expect((await repository.listVehicles()).map((v) => v.id)).toEqual(["ae86-demo"]);
    expect(onInvalid).toHaveBeenCalledTimes(1);
    expect(onInvalid.mock.calls[0]![0]).toBe("hostile-demo");
    expect((onInvalid.mock.calls[0]![1] as unknown[]).length).toBeGreaterThan(0);
  });
});

describe("Technical sheet: unit, source and status", () => {
  it("shows the 'Not verified' badge on every unverified spec, with unit and numbered source", async () => {
    renderRoute("/garage/ae86-demo");
    const specs = await screen.findByRole("region", { name: "Specifications" });
    const terms = within(specs).getAllByRole("term");
    expect(terms).toHaveLength(manifest.specs.length);
    expect(manifest.specs.every((s) => s.status === "unverified")).toBe(true);

    for (const spec of manifest.specs) {
      const term = within(specs).getByText(spec.label.en!, { selector: "dt" });
      const value = term.nextElementSibling as HTMLElement;
      const badge = within(value).getByRole("button", { name: "Not verified" });
      expect(badge).toHaveAccessibleDescription(/^Not verified:/);
      expect(value).toHaveTextContent(/Source: \[\d\] /);
      if (spec.unit) expect(value).toHaveTextContent(spec.unit);
    }
  });

  it("shows the badge only for unverified values", async () => {
    const m = clone(manifest);
    const ref = m.references[0]!.id;
    m.specs = [
      { key: "engine.bore", label: { en: "Bore" }, value: 81, unit: "mm", sourceRef: ref, status: "verified" },
      { key: "engine.stroke", label: { en: "Stroke" }, value: 77, unit: "mm", sourceRef: ref, status: "unverified" },
    ];
    renderRoute("/garage/ae86-demo", {
      listVehicles: async () => [],
      getVehicle: async (id) => ({ status: "ok", vehicleId: id ?? "", manifest: m }),
    });
    const specs = await screen.findByRole("region", { name: "Specifications" });
    const value = (label: string) => within(specs).getByText(label, { selector: "dt" }).nextElementSibling as HTMLElement;

    expect(within(value("Bore")).queryByRole("button", { name: "Not verified" })).toBeNull();
    expect(within(value("Bore")).getByText("Verified")).toHaveAttribute("data-status", "verified");
    expect(within(value("Stroke")).getByRole("button", { name: "Not verified" })).toBeInTheDocument();
    expect(value("Stroke")).toHaveTextContent("77 mm");
  });
});

describe("Fallback without WebGL", () => {
  it("renders the fallback with every component, without the 3D viewer", async () => {
    const getContext = mockNoWebGL();
    renderRoute("/explore/ae86-demo");
    const fallback = await screen.findByTestId("explorer-fallback");
    expect(getContext).toHaveBeenCalled();
    expect(fallback).toHaveAttribute("data-reason", "unsupported");
    expect(screen.getByTestId("explore-no-webgl")).toHaveTextContent("3D view unavailable");
    expect(within(fallback).getByRole("img", { name: "Side silhouette of the demonstration vehicle" })).toBeInTheDocument();

    const nav = within(fallback).getByRole("navigation", { name: "Components" });
    for (const c of manifest.components) {
      expect(within(nav).getByRole("button", { name: c.name.en, pressed: false })).toBeInTheDocument();
    }
    expect(screen.queryByTestId("viewer")).toBeNull();
    expect(viewer.renders).toBe(0);
    expect(document.querySelector("canvas")).toBeNull();
    expect(screen.getByTestId("demo-geometry-label")).toBeInTheDocument();
  });

  it("opens the educational panel for any component of the list", async () => {
    const user = userEvent.setup();
    mockNoWebGL();
    renderRoute("/explore/ae86-demo");
    const fallback = await screen.findByTestId("explorer-fallback");
    for (const c of manifest.components) {
      await user.click(within(fallback).getByRole("button", { name: c.name.en }));
      const panel = screen.getByRole("dialog", { name: c.name.en });
      expect(within(panel).getAllByText(c.function.en!).length).toBeGreaterThan(0);
      expect(within(panel).getAllByText(c.description.en!).length).toBeGreaterThan(0);
      expect(within(panel).getByTestId("part-panel-relations")).toBeInTheDocument();
      expect(within(panel).getByTestId("part-panel-sources")).toBeInTheDocument();
    }
  });
});

describe("Part panel: relations", () => {
  it("lists the mechanical relations and navigates to the related part", async () => {
    const user = userEvent.setup();
    mockNoWebGL();
    renderRoute("/explore/ae86-demo");
    const fallback = await screen.findByTestId("explorer-fallback");

    const block = component("engine-block");
    const crank = component("crankshaft");
    await user.click(within(fallback).getByRole("button", { name: block.name.en, pressed: false }));
    const panel = screen.getByRole("dialog", { name: block.name.en });
    const relations = within(panel).getByTestId("part-panel-relations");
    expect(within(relations).getByRole("heading", { level: 3, name: "Mechanical relations" })).toBeInTheDocument();
    for (const relation of block.relations ?? []) {
      const target = component(relation.target);
      expect(within(relations).getByRole("button", { name: `Select related part: ${target.name.en}` })).toBeInTheDocument();
    }

    await user.click(within(relations).getByRole("button", { name: `Select related part: ${crank.name.en}` }));
    expect(useExplorerStore.getState().selectedId).toBe("crankshaft");
    const crankPanel = screen.getByRole("dialog", { name: crank.name.en });
    expect(within(crankPanel).getByRole("heading", { level: 2, name: crank.name.en })).toHaveFocus();
    expect(within(crankPanel).getAllByText(crank.description.en!).length).toBeGreaterThan(0);
    expect(within(fallback).getByRole("button", { name: crank.name.en, pressed: true })).toBeInTheDocument();
  });
});

describe("Accessibility (axe-core) of the E4 pages", () => {
  it.each(["en", "pt-BR"])("/garage has no serious or critical violations (%s)", async (language) => {
    await act(async () => {
      await i18n.changeLanguage(language);
    });
    renderRoute("/garage");
    await screen.findByRole("list", { name: language === "en" ? "Available vehicles" : "Veículos disponíveis" });
    expect(await seriousViolations()).toEqual([]);
  });

  it.each(["en", "pt-BR"])("/garage/ae86-demo has no serious or critical violations (%s)", async (language) => {
    await act(async () => {
      await i18n.changeLanguage(language);
    });
    renderRoute("/garage/ae86-demo");
    await screen.findByRole("heading", { level: 1, name: language === "en" ? NAME_EN : NAME_PT });
    expect(await seriousViolations()).toEqual([]);
  });

  it.each(["en", "pt-BR"])("the fallback has no serious or critical violations, with and without the panel (%s)", async (language) => {
    await act(async () => {
      await i18n.changeLanguage(language);
    });
    mockNoWebGL();
    renderRoute("/explore/ae86-demo");
    await screen.findByTestId("explorer-fallback");
    expect(await seriousViolations()).toEqual([]);
    act(() => useExplorerStore.getState().select("engine-block"));
    expect(screen.getByTestId("part-panel")).toBeInTheDocument();
    expect(await seriousViolations()).toEqual([]);
  });
});
