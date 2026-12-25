/**
 * Viewer wiring tests without WebGL: React Three Fiber's Canvas, drei's
 * PerformanceMonitor and the R3F scene are replaced by DOM stand-ins that record
 * their props. Poses, limits and quality rules are covered by camera/quality tests.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import manifest from "../../../../../../packages/ivf-examples/ae86-demo/vehicle.ivf.json";
import { i18n } from "../../../i18n/index.js";
import { DEFAULT_EXPLORER_STATE, useExplorerStore } from "../store";
import { CAMERA_FAR, CAMERA_NEAR } from "./camera";
import Viewer from "./Viewer";

/* eslint-disable @typescript-eslint/no-explicit-any */
const captured = vi.hoisted(() => ({
  canvas: [] as any[],
  scene: [] as any[],
  monitor: [] as any[],
  canvasMounts: 0,
}));

vi.mock("@react-three/fiber", async () => {
  const React = await import("react");
  return {
    Canvas: (props: any) => {
      captured.canvas.push(props);
      React.useEffect(() => {
        captured.canvasMounts += 1;
      }, []);
      return React.createElement(
        "div",
        { "data-testid": "r3f-canvas", "aria-label": props["aria-label"] },
        props.children,
      );
    },
  };
});

vi.mock("@react-three/drei", () => ({
  PerformanceMonitor: (props: any) => {
    captured.monitor.push(props);
    return null;
  },
}));

vi.mock("./Scene", async () => {
  const React = await import("react");
  return {
    default: (props: any) => {
      captured.scene.push(props);
      return React.createElement("div", {
        "data-testid": "scene",
        "data-preset": props.preset.id,
        "data-reduced": String(props.reducedMotion),
      });
    },
  };
});

const HERE = dirname(fileURLToPath(import.meta.url));
const cameras = manifest.cameras;
const last = <T,>(list: T[]): T => list[list.length - 1] as T;

function setDevicePixelRatio(value: number) {
  Object.defineProperty(window, "devicePixelRatio", { value, configurable: true });
}

beforeEach(() => {
  captured.canvas.length = 0;
  captured.scene.length = 0;
  captured.monitor.length = 0;
  captured.canvasMounts = 0;
  useExplorerStore.getState().reset();
  setDevicePixelRatio(1);
});

afterEach(async () => {
  vi.unstubAllGlobals();
  delete (window as any).matchMedia;
  useExplorerStore.getState().reset();
  await i18n.changeLanguage("en");
});

describe("Viewer canvas", () => {
  it("renders on demand with an adaptive DPR and the preset camera", () => {
    setDevicePixelRatio(2);
    render(<Viewer assetPath="procedural:ae86-demo" cameras={cameras} />);
    const props = last(captured.canvas);
    expect(props.frameloop).toBe("demand");
    expect(props.dpr).toBeGreaterThanOrEqual(1);
    expect(props.dpr).toBeLessThanOrEqual(2);
    expect(props.camera).toEqual({ position: [4.5, 1.8, 5], fov: 40, near: CAMERA_NEAR, far: CAMERA_FAR });
    expect(screen.getByTestId("r3f-canvas")).toHaveAttribute(
      "aria-label",
      expect.stringContaining("demonstration vehicle"),
    );
    expect(last(captured.scene).assetPath).toBe("procedural:ae86-demo");
  });

  it("always shows the demonstration-geometry notice", () => {
    render(<Viewer assetPath="procedural:ae86-demo" cameras={cameras} />);
    const note = screen.getByRole("note");
    expect(note).toHaveTextContent("Demonstration geometry — not an exact replica.");
    expect(screen.getByRole("region", { name: "3D viewer" })).toContainElement(note);
  });

  it("translates the notice and labels to pt-BR", async () => {
    await i18n.changeLanguage("pt-BR");
    render(<Viewer assetPath="procedural:ae86-demo" cameras={cameras} />);
    expect(screen.getByRole("note")).toHaveTextContent("Geometria demonstrativa — não é uma réplica exata.");
    expect(screen.getByRole("region", { name: "Visualizador 3D" })).toBeInTheDocument();
  });

  it("adapts the DPR to the PerformanceMonitor factor within [1, 2]", () => {
    setDevicePixelRatio(3);
    render(<Viewer assetPath="procedural:ae86-demo" cameras={cameras} />);
    const monitor = last(captured.monitor);
    expect(monitor.factor).toBeGreaterThan(0);

    act(() => monitor.onChange({ factor: 0 }));
    expect(last(captured.canvas).dpr).toBe(1);
    act(() => last(captured.monitor).onChange({ factor: 1 }));
    expect(last(captured.canvas).dpr).toBe(2);
    act(() => last(captured.monitor).onFallback({ factor: 1 }));
    expect(last(captured.canvas).dpr).toBe(1);
  });
});

describe("Viewer camera presets", () => {
  it("uses the preset of the current mode by default", () => {
    render(<Viewer assetPath="procedural:ae86-demo" cameras={cameras} />);
    expect(screen.getByTestId("scene")).toHaveAttribute("data-preset", "exterior-three-quarter");
  });

  it("follows the explorer store (camera id, then mode)", () => {
    render(<Viewer assetPath="procedural:ae86-demo" cameras={cameras} />);
    act(() => useExplorerStore.getState().setMode("exploded"));
    expect(screen.getByTestId("scene")).toHaveAttribute("data-preset", "exploded-engine");
    act(() => useExplorerStore.getState().setCamera("engine-bay"));
    expect(screen.getByTestId("scene")).toHaveAttribute("data-preset", "engine-bay");
    act(() => useExplorerStore.getState().reset());
    expect(useExplorerStore.getState().mode).toBe(DEFAULT_EXPLORER_STATE.mode);
    expect(screen.getByTestId("scene")).toHaveAttribute("data-preset", "exterior-three-quarter");
  });

  it("explicit props override the store and unknown ids fall back", () => {
    const { rerender } = render(
      <Viewer assetPath="procedural:ae86-demo" cameras={cameras} cameraId="engine-bay" mode="exterior" />,
    );
    expect(screen.getByTestId("scene")).toHaveAttribute("data-preset", "engine-bay");
    rerender(<Viewer assetPath="procedural:ae86-demo" cameras={cameras} cameraId="nope" mode="exploded" />);
    expect(screen.getByTestId("scene")).toHaveAttribute("data-preset", "exploded-engine");
    rerender(<Viewer assetPath="procedural:ae86-demo" cameras={[]} cameraId={null} mode="engine" />);
    expect(screen.getByTestId("scene")).toHaveAttribute("data-preset", "default");
  });

  it("keeps the same preset object while nothing changes (no restarted transition)", () => {
    const { rerender } = render(<Viewer assetPath="procedural:ae86-demo" cameras={cameras} />);
    const first = last(captured.scene).preset;
    rerender(<Viewer assetPath="procedural:ae86-demo" cameras={cameras} />);
    expect(last(captured.scene).preset).toBe(first);
  });
});

describe("Viewer motion and context loss", () => {
  it("passes prefers-reduced-motion to the scene", () => {
    const matchMedia = vi.fn(() => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
    vi.stubGlobal("matchMedia", matchMedia);
    (window as any).matchMedia = matchMedia;
    render(<Viewer assetPath="procedural:ae86-demo" cameras={cameras} />);
    expect(screen.getByTestId("scene")).toHaveAttribute("data-reduced", "true");
  });

  it("allows motion when the preference is absent, and the prop can force it", () => {
    const { rerender } = render(<Viewer assetPath="procedural:ae86-demo" cameras={cameras} />);
    expect(screen.getByTestId("scene")).toHaveAttribute("data-reduced", "false");
    rerender(<Viewer assetPath="procedural:ae86-demo" cameras={cameras} reducedMotion />);
    expect(screen.getByTestId("scene")).toHaveAttribute("data-reduced", "true");
  });

  it("forwards the context-loss callback to the scene", () => {
    const onContextLost = vi.fn();
    render(<Viewer assetPath="procedural:ae86-demo" cameras={cameras} onContextLost={onContextLost} />);
    act(() => last(captured.scene).onContextLost());
    expect(onContextLost).toHaveBeenCalledTimes(1);
  });

  it("shows no context-loss message while the context is alive", () => {
    render(<Viewer assetPath="procedural:ae86-demo" cameras={cameras} />);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("shows a message when the context is lost and clears it on restoration", () => {
    render(<Viewer assetPath="procedural:ae86-demo" cameras={cameras} />);
    act(() => last(captured.scene).onContextLost());
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("The 3D view stopped responding.");
    expect(screen.getByRole("button", { name: "Reload viewer" })).toBeInTheDocument();
    // The demonstration notice stays visible.
    expect(screen.getByRole("note")).toBeInTheDocument();

    act(() => last(captured.scene).onContextRestored());
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("reloads the viewer (remounts the canvas) from the context-loss message", () => {
    render(<Viewer assetPath="procedural:ae86-demo" cameras={cameras} />);
    expect(captured.canvasMounts).toBe(1);
    act(() => last(captured.scene).onContextLost());
    act(() => screen.getByRole("button", { name: "Reload viewer" }).click());
    expect(captured.canvasMounts).toBe(2);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("translates the context-loss message to pt-BR", async () => {
    await i18n.changeLanguage("pt-BR");
    render(<Viewer assetPath="procedural:ae86-demo" cameras={cameras} />);
    act(() => last(captured.scene).onContextLost());
    expect(screen.getByRole("alert")).toHaveTextContent("A vista 3D parou de responder.");
    expect(screen.getByRole("button", { name: "Recarregar visualizador" })).toBeInTheDocument();
  });
});

describe("Viewer selection, highlight and isolation", () => {
  const { systems, components } = manifest;
  const renderWithParts = () =>
    render(<Viewer assetPath="procedural:ae86-demo" cameras={cameras} systems={systems} components={components} />);
  const selection = () => last(captured.scene).selection;

  function mockPointer(fine: boolean) {
    const matchMedia = vi.fn((query: string) => ({
      matches: query.includes("pointer: fine") ? fine : false,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    vi.stubGlobal("matchMedia", matchMedia);
    (window as any).matchMedia = matchMedia;
  }

  it("is display-only without components", () => {
    render(<Viewer assetPath="procedural:ae86-demo" cameras={cameras} />);
    expect(selection()).toBeUndefined();
  });

  it("maps scene nodes to the declared selectable components", () => {
    renderWithParts();
    const s = selection();
    expect(s.index.get("Body_Hood")).toBe("hood");
    expect(s.index.get("Engine_Crankshaft")).toBe("crankshaft");
    expect([...s.selectableIds].sort()).toEqual(components.map((c) => c.id).sort());
    expect([...s.visuals.values()].every((v: string) => v === "normal")).toBe(true);
  });

  it("selecting in the canvas updates the store and highlights the part", () => {
    renderWithParts();
    act(() => selection().onSelect("crankshaft"));
    expect(useExplorerStore.getState().selectedId).toBe("crankshaft");
    expect(selection().visuals.get("crankshaft")).toBe("selected");
    expect(selection().visuals.get("piston-1")).toBe("normal");
  });

  it("dims the other parts while isolating and hides the body on demand", () => {
    renderWithParts();
    act(() => useExplorerStore.getState().isolate(["crankshaft", "rod-1"]));
    expect(selection().visuals.get("crankshaft")).toBe("normal");
    expect(selection().visuals.get("piston-1")).toBe("dimmed");
    act(() => useExplorerStore.getState().clearIsolation());
    act(() => useExplorerStore.getState().setBodyVisible(false));
    expect(selection().visuals.get("body-shell")).toBe("hidden");
    expect(selection().visuals.get("hood")).toBe("hidden");
    expect(selection().visuals.get("engine-block")).toBe("normal");
  });

  it("dims the parts of other systems in Engine mode and restores them in Exterior", () => {
    renderWithParts();
    act(() => useExplorerStore.getState().setMode("engine"));
    expect(selection().visuals.get("crankshaft")).toBe("normal");
    expect(selection().visuals.get("wheel-front-left")).toBe("dimmed");
    act(() => useExplorerStore.getState().setMode("exterior"));
    expect([...selection().visuals.values()].every((v: string) => v === "normal")).toBe(true);
  });

  it("can hide instead of dim the non-isolated parts", () => {
    render(
      <Viewer
        assetPath="procedural:ae86-demo"
        cameras={cameras}
        systems={systems}
        components={components}
        isolationStyle="hide"
      />,
    );
    act(() => useExplorerStore.getState().isolate(["crankshaft"]));
    expect(selection().visuals.get("piston-1")).toBe("hidden");
  });

  it("Esc clears the selection", () => {
    renderWithParts();
    act(() => useExplorerStore.getState().select("hood"));
    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    });
    expect(useExplorerStore.getState().selectedId).toBeNull();
  });

  it("has no hover on touch/coarse pointers", () => {
    mockPointer(false);
    renderWithParts();
    expect(selection().hoverEnabled).toBe(false);
    act(() => selection().onHover("crankshaft"));
    expect(selection().visuals.get("crankshaft")).toBe("normal");
  });

  it("hands the declared moving parts, explode factor and openings to the scene", () => {
    renderWithParts();
    const articulation = () => last(captured.scene).articulation;
    expect(articulation().explode).toBe(0);
    expect(articulation().parts.map((p: { id: string }) => p.id)).toEqual(
      expect.arrayContaining(["hood", "door-left", "door-right", "crankshaft"]),
    );
    expect(articulation().parts.map((p: { id: string }) => p.id)).not.toContain("body-shell");
    act(() => {
      useExplorerStore.getState().setExplode(0.7);
      useExplorerStore.getState().setOpening("hood", 1);
    });
    expect(articulation().explode).toBeCloseTo(0.7);
    expect(articulation().openings).toEqual({ hood: 1 });
    act(() => useExplorerStore.getState().reset());
    expect(articulation().explode).toBe(0);
    expect(articulation().openings).toEqual({});
  });

  it("shows a hover highlight with a fine pointer", () => {
    mockPointer(true);
    renderWithParts();
    expect(selection().hoverEnabled).toBe(true);
    act(() => selection().onHover("crankshaft"));
    expect(selection().visuals.get("crankshaft")).toBe("hovered");
    act(() => selection().onHover(null));
    expect(selection().visuals.get("crankshaft")).toBe("normal");
  });
});

describe("Viewer engine animation", () => {
  const { systems, components, animations } = manifest;
  const NOTICE = "engine-animation-notice";
  const engine = () => last(captured.scene).articulation.engine;

  it("is active, with its notice, only in Engine mode", () => {
    render(
      <Viewer
        assetPath="procedural:ae86-demo"
        cameras={cameras}
        systems={systems}
        components={components}
        animations={animations}
      />,
    );
    const { parts } = last(captured.scene).articulation;
    expect(engine()).toBeUndefined();
    expect(screen.queryByTestId(NOTICE)).toBeNull();

    act(() => useExplorerStore.getState().setMode("engine"));
    expect(engine().params.firingOrder).toEqual([1, 3, 4, 2]);
    expect(screen.getByTestId(NOTICE)).toHaveTextContent("Educational animation — not a physical simulation");
    // Same parts in every mode: switching does not reset the openings.
    expect(last(captured.scene).articulation.parts).toBe(parts);

    act(() => useExplorerStore.getState().setMode("exploded"));
    expect(engine()).toBeUndefined();
    expect(screen.queryByTestId(NOTICE)).toBeNull();
  });

  it("does not exist when the package declares no animation", () => {
    render(
      <Viewer assetPath="procedural:ae86-demo" cameras={cameras} systems={systems} components={components} mode="engine" />,
    );
    expect(engine()).toBeUndefined();
    expect(screen.queryByTestId(NOTICE)).toBeNull();
  });
});

describe("Scene source (static checks)", () => {
  const scene = readFileSync(join(HERE, "Scene.tsx"), "utf8");

  it("uses a local procedural environment, never a remote HDR or preset", () => {
    expect(scene).toMatch(/<Environment[^>]*frames=\{1\}/);
    expect(scene).toMatch(/<Lightformer/);
    expect(scene).not.toMatch(/<Environment[^>]*\b(preset|files|path)=/);
    expect(scene).not.toMatch(/https?:\/\//);
    expect(scene).not.toMatch(/\.hdr\b/);
  });

  it("limits zoom and polar angle on OrbitControls and disables pan", () => {
    for (const prop of ["minDistance", "maxDistance", "minPolarAngle", "maxPolarAngle"]) {
      expect(scene).toContain(`${prop}={limits.${prop}}`);
    }
    expect(scene).toContain("enablePan={false}");
  });

  it("disposes the model it builds", () => {
    expect(scene).toMatch(/created\?\.dispose\(\)/);
  });

  it("raycasts clicks/taps through the selection rules and disposes the highlight controller", () => {
    expect(scene).toMatch(/onClick=/);
    expect(scene).toContain("isClickGesture(event.delta)");
    expect(scene).toContain("pickComponent(event.intersections");
    expect(scene).toMatch(/createHighlightController\(/);
    expect(scene).toMatch(/created\.dispose\(\)/);
    // Hover handlers exist only when hover is enabled (fine pointer).
    expect(scene).toMatch(/onPointerMove=\{\s*hoverEnabled/);
  });
});
