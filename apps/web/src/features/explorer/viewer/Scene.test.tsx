/**
 * Scene lifecycle tests without WebGL: `useThree` returns a hand-made state (a real
 * three.js Scene, a plain canvas element and spies), so the resource disposer and the
 * context-loss watcher run their real code in jsdom.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { act, render } from "@testing-library/react";
import { StrictMode } from "react";
import { BoxGeometry, Mesh, MeshStandardMaterial, Scene as ThreeScene, Texture } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ContextLossWatcher, SceneResourceDisposer } from "./Scene";

/* eslint-disable @typescript-eslint/no-explicit-any */
const state = vi.hoisted(() => ({ current: null as any }));

vi.mock("@react-three/fiber", () => ({
  useThree: (selector: (s: any) => unknown) => selector(state.current),
  useFrame: () => undefined,
}));

vi.mock("@react-three/drei", () => ({
  Environment: () => null,
  Lightformer: () => null,
  OrbitControls: () => null,
}));

const HERE = dirname(fileURLToPath(import.meta.url));

function freshState() {
  return {
    scene: new ThreeScene(),
    gl: { domElement: document.createElement("canvas"), renderLists: { dispose: vi.fn() } },
    invalidate: vi.fn(),
  };
}

function addMesh() {
  const texture = new Texture();
  const mesh = new Mesh(new BoxGeometry(), new MeshStandardMaterial({ map: texture }));
  state.current.scene.add(mesh);
  return {
    mesh,
    geometry: vi.spyOn(mesh.geometry, "dispose"),
    material: vi.spyOn(mesh.material, "dispose"),
    texture: vi.spyOn(texture, "dispose"),
  };
}

beforeEach(() => {
  state.current = freshState();
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("SceneResourceDisposer", () => {
  it("disposes every geometry, material and texture of the scene on unmount", () => {
    const spies = addMesh();
    const environment = new Texture();
    state.current.scene.environment = environment;
    const envSpy = vi.spyOn(environment, "dispose");

    const { unmount } = render(<SceneResourceDisposer />);
    act(() => vi.runAllTimers());
    expect(spies.geometry).not.toHaveBeenCalled();

    unmount();
    act(() => vi.runAllTimers());
    expect(spies.geometry).toHaveBeenCalledTimes(1);
    expect(spies.material).toHaveBeenCalledTimes(1);
    expect(spies.texture).toHaveBeenCalledTimes(1);
    expect(envSpy).toHaveBeenCalledTimes(1);
    expect(state.current.gl.renderLists.dispose).toHaveBeenCalledTimes(1);
  });

  it("snapshots the tree at unmount, so objects detached afterwards are still released", () => {
    const spies = addMesh();
    const { unmount } = render(<SceneResourceDisposer />);
    unmount();
    state.current.scene.remove(spies.mesh);
    act(() => vi.runAllTimers());
    expect(spies.geometry).toHaveBeenCalledTimes(1);
  });

  it("does not release resources on StrictMode's simulated unmount", () => {
    const spies = addMesh();
    const { unmount } = render(
      <StrictMode>
        <SceneResourceDisposer />
      </StrictMode>,
    );
    act(() => vi.runAllTimers());
    expect(spies.geometry).not.toHaveBeenCalled();
    expect(state.current.gl.renderLists.dispose).not.toHaveBeenCalled();

    unmount();
    act(() => vi.runAllTimers());
    expect(spies.geometry).toHaveBeenCalledTimes(1);
  });
});

describe("ContextLossWatcher", () => {
  const lost = () => new Event("webglcontextlost", { cancelable: true });
  const restored = () => new Event("webglcontextrestored");

  it("reports loss and restoration, and redraws after restoration", () => {
    const onContextLost = vi.fn();
    const onContextRestored = vi.fn();
    render(<ContextLossWatcher onContextLost={onContextLost} onContextRestored={onContextRestored} />);
    const canvas: HTMLCanvasElement = state.current.gl.domElement;

    const event = lost();
    act(() => {
      canvas.dispatchEvent(event);
    });
    expect(onContextLost).toHaveBeenCalledTimes(1);
    expect(event.defaultPrevented).toBe(true);

    act(() => {
      canvas.dispatchEvent(restored());
    });
    expect(onContextRestored).toHaveBeenCalledTimes(1);
    expect(state.current.invalidate).toHaveBeenCalled();
  });

  it("uses the latest callbacks and stops listening on unmount", () => {
    const first = vi.fn();
    const second = vi.fn();
    const { rerender, unmount } = render(<ContextLossWatcher onContextLost={first} />);
    rerender(<ContextLossWatcher onContextLost={second} />);
    const canvas: HTMLCanvasElement = state.current.gl.domElement;
    act(() => {
      canvas.dispatchEvent(lost());
    });
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);

    unmount();
    canvas.dispatchEvent(lost());
    expect(second).toHaveBeenCalledTimes(1);
  });
});

describe("Scene source (resource lifecycle)", () => {
  const source = readFileSync(join(HERE, "Scene.tsx"), "utf8");

  it("renders the resource disposer before every other scene child", () => {
    const body = source.slice(source.indexOf("export default function Scene"));
    const disposerAt = body.indexOf("<SceneResourceDisposer />");
    expect(disposerAt).toBeGreaterThan(-1);
    for (const child of ["<color", "<StudioLighting", "<StudioFloor", "<ViewerModelNode", "<CameraRig"]) {
      expect(body.indexOf(child)).toBeGreaterThan(disposerAt);
    }
  });

  it("wires context restoration into the watcher", () => {
    expect(source).toContain("onContextRestored={onContextRestored}");
  });
});
