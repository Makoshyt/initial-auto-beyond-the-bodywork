/**
 * /explore/:vehicleId without a browser or WebGL: the lazy viewer is replaced by a DOM
 * stand-in that records its props, and WebGL detection is switched per test.
 */
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import manifest from "../../../../packages/ivf-examples/ae86-demo/vehicle.ivf.json";
import { getCapabilities } from "../features/explorer/capabilities";
import { LITE_MODE_STORAGE_KEY } from "../features/explorer/renderMode";
import { EXPLORER_MODES, useExplorerStore } from "../features/explorer/store";
import { i18n } from "../i18n/index.js";
import { routes } from "../routes.js";

/* eslint-disable @typescript-eslint/no-explicit-any */
const state = vi.hoisted(() => ({ webgl: true, viewerProps: [] as any[] }));

vi.mock("../features/explorer/webgl", () => ({ detectWebGL: () => state.webgl }));

vi.mock("../features/explorer/viewer/LazyViewer", async () => {
  const React = await import("react");
  return {
    LazyViewer: (props: any) => {
      state.viewerProps.push(props);
      return React.createElement("div", { "data-testid": "viewer", "data-asset": props.assetPath });
    },
  };
});

vi.mock("../features/explorer/vehiclePackages", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../features/explorer/vehiclePackages")>();
  const registry = { ...actual.STATIC_PACKAGES, "broken-demo": { ivfVersion: "0.1", id: "broken-demo" } };
  return { ...actual, loadVehiclePackage: (id: string | undefined) => actual.loadVehiclePackage(id, registry) };
});

const caps = getCapabilities(manifest as any);
const MODE_LABELS: Record<string, string> = {
  exterior: "Exterior",
  engine: "Engine",
  exploded: "Exploded view",
  transmission: "Transmission",
  suspension: "Suspension",
  brakes: "Brakes",
};

function renderAt(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(<RouterProvider router={router} />);
  return router;
}

async function renderExplorer() {
  const router = renderAt("/explore/ae86-demo");
  await screen.findByRole("heading", { level: 1, name: "Explore ae86-demo" });
  return router;
}

beforeEach(() => {
  state.webgl = true;
  state.viewerProps.length = 0;
  window.localStorage.clear();
  useExplorerStore.getState().reset();
});

afterEach(async () => {
  useExplorerStore.getState().reset();
  await act(async () => {
    await i18n.changeLanguage("en");
  });
});

describe("ExplorePage with WebGL", () => {
  it("passes the validated package to the viewer", async () => {
    await renderExplorer();
    expect(screen.getByTestId("viewer")).toHaveAttribute("data-asset", "procedural:ae86-demo");
    const props = state.viewerProps[state.viewerProps.length - 1];
    expect(props.cameras).toEqual(manifest.cameras);
    expect(props.components).toEqual(manifest.components);
    expect(props.systems).toEqual(manifest.systems);
    expect(props.showDemoLabel).toBe(false);
    expect(screen.queryByTestId("explore-no-webgl")).toBeNull();
  });

  it("always shows the demonstration-geometry label", async () => {
    await renderExplorer();
    const label = screen.getByTestId("demo-geometry-label");
    expect(label).toHaveTextContent("Demonstration geometry — not an exact replica");
    expect(label).toHaveAttribute("role", "note");
  });

  it("lists only the modes the package supports, in order", async () => {
    await renderExplorer();
    const toolbar = screen.getByRole("toolbar", { name: "Exploration modes" });
    const shown = within(toolbar)
      .getAllByRole("button")
      .map((b) => b.getAttribute("data-mode"));
    expect(shown).toEqual(caps.modes);
    for (const mode of EXPLORER_MODES.filter((m) => !caps.modes.includes(m))) {
      expect(within(toolbar).queryByRole("button", { name: MODE_LABELS[mode] })).toBeNull();
    }
  });

  it("switches modes from the toolbar and resets the explicit camera", async () => {
    const user = userEvent.setup();
    await renderExplorer();
    act(() => useExplorerStore.getState().setCamera("some-camera"));
    const toolbar = screen.getByRole("toolbar", { name: "Exploration modes" });
    const engine = within(toolbar).getByRole("button", { name: "Engine" });
    expect(engine).toHaveAttribute("aria-pressed", "false");
    await user.click(engine);
    expect(engine).toHaveAttribute("aria-pressed", "true");
    expect(useExplorerStore.getState().mode).toBe("engine");
    expect(useExplorerStore.getState().cameraId).toBeNull();
  });

  it("applies the view of each mode and restores the car in Exterior", async () => {
    const user = userEvent.setup();
    await renderExplorer();
    const toolbar = screen.getByRole("toolbar", { name: "Exploration modes" });
    const enter = (name: string) => user.click(within(toolbar).getByRole("button", { name }));
    const firstSystem = () =>
      within(screen.getByTestId("component-list")).getAllByRole("heading", { level: 3 })[0]?.textContent;
    const systemName = (id: string) => manifest.systems.find((s) => s.id === id)!.name.en;
    expect(firstSystem()).toBe(systemName("body"));

    await enter("Engine");
    expect(useExplorerStore.getState()).toMatchObject({ mode: "engine", bodyVisible: false, explode: 0 });
    expect(screen.getByRole("button", { name: "Hide body" })).toHaveAttribute("aria-pressed", "true");
    expect(firstSystem()).toBe(systemName("engine"));

    await enter("Exploded view");
    expect(useExplorerStore.getState()).toMatchObject({ mode: "exploded", explode: 1 });
    expect(screen.getByRole("slider", { name: "Exploded view" })).toHaveValue("1");
    expect(firstSystem()).toBe(systemName("wheels"));

    act(() => useExplorerStore.getState().isolate(["crankshaft"]));
    await enter("Exterior");
    expect(useExplorerStore.getState()).toMatchObject({
      mode: "exterior",
      bodyVisible: true,
      explode: 0,
      isolatedIds: [],
      openings: {},
    });
    expect(screen.getByRole("button", { name: "Restore" })).toBeDisabled();
  });

  it("shows the engine animation controls only in Engine mode with the 3D view", async () => {
    const user = userEvent.setup();
    await renderExplorer();
    expect(state.viewerProps[state.viewerProps.length - 1].animations).toEqual(manifest.animations);
    expect(screen.queryByTestId("engine-animation-controls")).toBeNull();
    act(() => useExplorerStore.getState().setMode("engine"));
    expect(screen.getByTestId("engine-animation-controls")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Lite mode" }));
    expect(screen.queryByTestId("engine-animation-controls")).toBeNull();
  });

  it("offers the declared actions: explode, hide body, hood, doors and restore", async () => {
    const user = userEvent.setup();
    await renderExplorer();
    const slider = screen.getByRole("slider", { name: "Exploded view" });
    fireEvent.change(slider, { target: { value: "0.5" } });
    expect(useExplorerStore.getState().explode).toBe(0.5);

    await user.click(screen.getByRole("button", { name: "Hide body" }));
    expect(useExplorerStore.getState().bodyVisible).toBe(false);
    await user.click(screen.getByRole("button", { name: "Open hood" }));
    await user.click(screen.getByRole("button", { name: "Open doors" }));
    expect(Object.values(useExplorerStore.getState().openings).some((v) => v > 0)).toBe(true);

    await user.click(screen.getByRole("button", { name: "Restore" }));
    const s = useExplorerStore.getState();
    expect(s.explode).toBe(0);
    expect(s.bodyVisible).toBe(true);
    expect(Object.values(s.openings).every((v) => v === 0)).toBe(true);
  });

  it("selects and isolates a component from the panel", async () => {
    const user = userEvent.setup();
    await renderExplorer();
    const first = caps.isolatableIds.find((id) => caps.selectableIds.includes(id));
    expect(first).toBeDefined();
    const button = document.querySelector(`[data-component-id="${first}"]`) as HTMLButtonElement;
    await user.click(button);
    expect(useExplorerStore.getState().selectedId).toBe(first);
    const isolate = within(button.parentElement as HTMLElement).getByRole("button", { name: /^Isolate / });
    await user.click(isolate);
    expect(useExplorerStore.getState().isolatedIds).toEqual([first]);
  });

  it("starts from a clean explorer state", async () => {
    act(() => {
      useExplorerStore.getState().setExplode(0.7);
      useExplorerStore.getState().select("engine-block");
    });
    await renderExplorer();
    expect(useExplorerStore.getState().explode).toBe(0);
    expect(useExplorerStore.getState().selectedId).toBeNull();
  });

  it("is translated to Brazilian Portuguese", async () => {
    await act(async () => {
      await i18n.changeLanguage("pt-BR");
    });
    renderAt("/explore/ae86-demo");
    await screen.findByRole("heading", { level: 1, name: "Explorar ae86-demo" });
    expect(screen.getByRole("toolbar", { name: "Modos de exploração" })).toBeInTheDocument();
    expect(screen.getByTestId("demo-geometry-label")).toHaveTextContent("Geometria demonstrativa — não é uma réplica exata");
  });
});

describe("ExplorePage without WebGL", () => {
  it("keeps the label, the panel and the controls without loading the viewer", async () => {
    state.webgl = false;
    await renderExplorer();
    expect(screen.queryByTestId("viewer")).toBeNull();
    expect(state.viewerProps).toHaveLength(0);
    expect(screen.getByTestId("explore-no-webgl")).toHaveTextContent("3D view unavailable");
    expect(screen.getByTestId("demo-geometry-label")).toBeInTheDocument();
    expect(screen.getByTestId("component-list")).toBeInTheDocument();
    expect(screen.getByTestId("articulation-controls")).toBeInTheDocument();
  });

  it("opens the part panel from the component list and follows relations", async () => {
    const user = userEvent.setup();
    state.webgl = false;
    await renderExplorer();
    expect(screen.queryByTestId("part-panel")).toBeNull();
    const block = manifest.components.find((c) => c.id === "engine-block")!;
    const crank = manifest.components.find((c) => c.id === "crankshaft")!;
    await user.click(screen.getByRole("button", { name: block.name.en, pressed: false }));
    const panel = screen.getByRole("dialog", { name: block.name.en });
    expect(within(panel).getByText(block.function.en)).toBeInTheDocument();
    await user.click(within(panel).getByRole("button", { name: `Select related part: ${crank.name.en}` }));
    expect(useExplorerStore.getState().selectedId).toBe("crankshaft");
    expect(screen.getByRole("dialog", { name: crank.name.en })).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(screen.queryByTestId("part-panel")).toBeNull();
  });

  it("shows the static illustration and every component grouped by system, without a Lite toggle", async () => {
    state.webgl = false;
    await renderExplorer();
    const fallback = screen.getByTestId("explorer-fallback");
    expect(fallback).toHaveAttribute("data-reason", "unsupported");
    expect(within(fallback).getByRole("img", { name: "Side silhouette of the demonstration vehicle" })).toBeInTheDocument();
    expect(screen.getAllByTestId("component-list")).toHaveLength(1);
    for (const component of manifest.components) {
      expect(within(fallback).getByRole("button", { name: component.name.en, pressed: false })).toBeInTheDocument();
    }
    expect(screen.queryByRole("toolbar")).toBeNull();
    expect(screen.queryByTestId("lite-mode-toggle")).toBeNull();
  });

  it.each(["en", "pt-BR"])("has no serious or critical axe violations (%s)", async (language) => {
    state.webgl = false;
    await act(async () => {
      await i18n.changeLanguage(language);
    });
    renderAt("/explore/ae86-demo");
    await screen.findByTestId("explorer-fallback");
    const run = async () => {
      const results = await axe.run(document.body, {
        resultTypes: ["violations"],
        rules: { "color-contrast": { enabled: false } },
      });
      return results.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => v.id);
    };
    expect(await run()).toEqual([]);
    act(() => useExplorerStore.getState().select("engine-block"));
    expect(screen.getByTestId("part-panel")).toBeInTheDocument();
    expect(await run()).toEqual([]);
  });
});

describe("ExplorePage Lite mode and context loss", () => {
  it("switches to the fallback in Lite mode, remembers it, and goes back to 3D", async () => {
    const user = userEvent.setup();
    await renderExplorer();
    const toggle = screen.getByRole("button", { name: "Lite mode" });
    expect(toggle).toHaveAttribute("aria-pressed", "false");

    await user.click(toggle);
    expect(toggle).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByTestId("viewer")).toBeNull();
    expect(screen.getByTestId("explorer-fallback")).toHaveAttribute("data-reason", "lite");
    expect(window.localStorage.getItem(LITE_MODE_STORAGE_KEY)).toBe("1");

    await user.click(screen.getByRole("button", { name: "Back to the 3D view" }));
    expect(screen.getByTestId("viewer")).toBeInTheDocument();
    expect(screen.queryByTestId("explorer-fallback")).toBeNull();
    expect(window.localStorage.getItem(LITE_MODE_STORAGE_KEY)).toBeNull();
  });

  it("starts in Lite mode when the preference is stored, without loading the viewer", async () => {
    window.localStorage.setItem(LITE_MODE_STORAGE_KEY, "1");
    await renderExplorer();
    expect(state.viewerProps).toHaveLength(0);
    expect(screen.getByTestId("explorer-fallback")).toHaveAttribute("data-reason", "lite");
    expect(screen.getByRole("button", { name: "Lite mode" })).toHaveAttribute("aria-pressed", "true");
  });

  it("keeps the selection and the panel when switching to Lite mode", async () => {
    const user = userEvent.setup();
    await renderExplorer();
    act(() => useExplorerStore.getState().select("crankshaft"));
    await user.click(screen.getByRole("button", { name: "Lite mode" }));
    const crank = manifest.components.find((c) => c.id === "crankshaft")!;
    expect(screen.getByRole("dialog", { name: crank.name.en })).toBeInTheDocument();
  });

  it("falls back when the WebGL context is lost and can retry the 3D view", async () => {
    const user = userEvent.setup();
    await renderExplorer();
    const props = state.viewerProps[state.viewerProps.length - 1];
    expect(typeof props.onContextLost).toBe("function");

    act(() => props.onContextLost());
    expect(screen.queryByTestId("viewer")).toBeNull();
    const fallback = screen.getByTestId("explorer-fallback");
    expect(fallback).toHaveAttribute("data-reason", "context-lost");
    expect(within(fallback).getByRole("status")).toHaveTextContent("3D view interrupted");
    expect(window.localStorage.getItem(LITE_MODE_STORAGE_KEY)).toBeNull();

    await user.click(screen.getByRole("button", { name: "Try the 3D view again" }));
    expect(screen.getByTestId("viewer")).toBeInTheDocument();
    expect(screen.queryByTestId("explorer-fallback")).toBeNull();
  });
});

describe("ExplorePage errors", () => {
  it("shows a friendly message for an unknown vehicle", async () => {
    renderAt("/explore/rx7-fd");
    expect(await screen.findByRole("heading", { level: 1, name: "Vehicle not found" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to the garage" })).toHaveAttribute("href", "/garage");
    expect(screen.queryByTestId("viewer")).toBeNull();
  });

  it("shows a friendly message with details for an invalid package", async () => {
    renderAt("/explore/broken-demo");
    expect(
      await screen.findByRole("heading", { level: 1, name: "This vehicle package could not be opened" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Technical details")).toBeInTheDocument();
    expect(screen.getByTestId("explore-invalid").querySelectorAll("li").length).toBeGreaterThan(0);
    expect(screen.queryByTestId("viewer")).toBeNull();
    expect(screen.queryByRole("toolbar")).toBeNull();
  });

  it("keeps the 404 page for malformed ids", async () => {
    renderAt("/explore/Bad_ID");
    expect(await screen.findByRole("heading", { level: 1, name: "Page not found" })).toBeInTheDocument();
  });
});
