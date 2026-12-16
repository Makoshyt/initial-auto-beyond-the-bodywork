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
}));

vi.mock("@react-three/fiber", async () => {
  const React = await import("react");
  return {
    Canvas: (props: any) => {
      captured.canvas.push(props);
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
    last(captured.scene).onContextLost();
    expect(onContextLost).toHaveBeenCalledTimes(1);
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
});
