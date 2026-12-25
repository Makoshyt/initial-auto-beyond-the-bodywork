/**
 * Engine animation in the scene without WebGL: the real ViewerModelNode and procedural
 * model, with R3F's hooks replaced so each test runs frames by hand and counts the
 * frames requested (`frameloop="demand"`).
 */
import { act, render } from "@testing-library/react";
import type { Object3D } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import manifest from "../../../../../../packages/ivf-examples/ae86-demo/vehicle.ivf.json";
import { buildArticulatedParts } from "../articulation";
import { type EngineAnimation, getEngineAnimation, useEnginePlaybackStore } from "../engineAnimation";
import { AE86_DEMO_ENGINE } from "../procedural/ae86Demo";
import { ViewerModelNode } from "./Scene";

/* eslint-disable @typescript-eslint/no-explicit-any */
const r3f = vi.hoisted(() => ({
  frame: null as null | ((state: unknown, delta: number) => void),
  invalidate: null as any,
  root: null as any,
}));

vi.mock("@react-three/fiber", () => ({
  useThree: (selector: (s: any) => unknown) => selector({ invalidate: r3f.invalidate }),
  useFrame: (callback: (state: unknown, delta: number) => void) => {
    r3f.frame = callback;
  },
}));

vi.mock("@react-three/drei", () => ({
  Environment: () => null,
  Lightformer: () => null,
  OrbitControls: () => null,
}));

vi.mock("./models", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./models")>();
  return {
    ...actual,
    createViewerModel: (path: unknown) => {
      const model = actual.createViewerModel(path);
      r3f.root = model?.root;
      return model;
    },
  };
});

const parts = buildArticulatedParts(manifest);
const engine = getEngineAnimation(manifest) as EngineAnimation;
const playback = () => useEnginePlaybackStore.getState();
const node = (name: string): Object3D => r3f.root.getObjectByName(name);
const snapshot = () => r3f.root.children.map((c: Object3D) => [c.name, c.position.toArray(), c.quaternion.toArray()]);

function element(active: boolean, explode = 0) {
  return (
    <ViewerModelNode
      assetPath="procedural:ae86-demo"
      articulation={{ parts, explode, openings: {}, engine: active ? engine : undefined }}
    />
  );
}

/** Runs one frame and returns how many further frames it requested. */
function frame(delta = 0.05): number {
  r3f.invalidate.mockClear();
  act(() => r3f.frame?.(null, delta));
  return r3f.invalidate.mock.calls.length;
}

beforeEach(() => {
  r3f.invalidate = vi.fn();
  // <primitive> is an R3F element: React DOM only warns that it does not know the tag.
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  playback().stop();
  playback().setSpeed(1);
});

afterEach(() => {
  playback().stop();
  vi.restoreAllMocks();
});

describe("explosion when the mode changes", () => {
  const PISTON = "Engine_Piston_1";
  const OFFSET = 0.45;
  const view = (mode: "exterior" | "exploded", explode: number, reducedMotion = false, openings = {}) => (
    <ViewerModelNode
      assetPath="procedural:ae86-demo"
      reducedMotion={reducedMotion}
      articulation={{ parts, explode, openings, mode }}
    />
  );
  const height = () => node(PISTON).position.y;

  it("travels smoothly to the target and back, then stops requesting frames", () => {
    const { rerender } = render(view("exterior", 0));
    const rest = height();
    rerender(view("exploded", 1));
    expect(height()).toBe(rest);
    expect(frame()).toBe(1);
    expect(height()).toBeGreaterThan(rest);
    expect(height()).toBeLessThan(rest + OFFSET);

    // An unrelated update does not cut the transition short.
    rerender(view("exploded", 1, false, { hood: 1 }));
    expect(height()).toBeLessThan(rest + OFFSET);

    for (let i = 0; i < 40; i++) frame();
    expect(height()).toBeCloseTo(rest + OFFSET, 9);
    expect(frame()).toBe(0);

    rerender(view("exterior", 0));
    for (let i = 0; i < 40; i++) frame();
    expect(height()).toBe(rest);
    expect(frame()).toBe(0);
  });

  it("follows the slider immediately, even during a transition", () => {
    const { rerender } = render(view("exterior", 0));
    const rest = height();
    rerender(view("exploded", 1));
    frame();
    rerender(view("exploded", 0.5));
    expect(height()).toBeCloseTo(rest + OFFSET / 2, 9);
    expect(frame()).toBe(0);
  });

  it("is instant under reduced motion", () => {
    const { rerender } = render(view("exterior", 0, true));
    const rest = height();
    rerender(view("exploded", 1, true));
    expect(height()).toBeCloseTo(rest + OFFSET, 9);
    expect(frame()).toBe(0);
  });
});

describe("engine animation in the scene", () => {
  it("requests frames only while playing", () => {
    render(element(true));
    expect(frame()).toBe(0);

    r3f.invalidate.mockClear();
    act(() => playback().setPlaying(true));
    expect(r3f.invalidate).toHaveBeenCalled();
    expect(frame()).toBe(1);
    expect(playback().angle).toBeGreaterThan(0);

    act(() => playback().setPlaying(false));
    const paused = playback().angle;
    expect(frame()).toBe(0);
    expect(playback().angle).toBe(paused);
  });

  it("does not animate outside Engine mode, even if the store says playing", () => {
    render(element(false));
    const rest = snapshot();
    act(() => playback().setPlaying(true));
    expect(frame()).toBe(0);
    expect(playback().angle).toBe(0);
    expect(snapshot()).toEqual(rest);
  });

  it("a paused step draws one pose with rods joining crankpins and pistons", () => {
    render(element(true));
    r3f.invalidate.mockClear();
    act(() => playback().step(1));
    expect(r3f.invalidate).toHaveBeenCalledTimes(1);

    const theta = playback().angle;
    const { origin, crankRadius, crankPhases, rodLength } = AE86_DEMO_ENGINE;
    crankPhases.forEach((phase, i) => {
      const rod = node(`Engine_Rod_${i + 1}`);
      const piston = node(`Engine_Piston_${i + 1}`);
      expect(rod.position.x).toBeCloseTo(origin[0] + crankRadius * Math.sin(theta + phase), 9);
      expect(rod.position.y).toBeCloseTo(origin[1] + crankRadius * Math.cos(theta + phase), 9);
      // The small end of the rod (local +Y) meets the wrist pin of its piston.
      const smallEnd = rod.up.clone().set(0, rodLength, 0).applyQuaternion(rod.quaternion).add(rod.position);
      expect(smallEnd.x).toBeCloseTo(piston.position.x, 9);
      expect(smallEnd.y).toBeCloseTo(piston.position.y, 9);
    });
    expect(node("Engine_Crankshaft").rotation.z).toBeCloseTo(-theta, 9);
    expect(node("Engine_Camshaft_Intake").rotation.z).toBeCloseTo(-theta / 2, 9);
  });

  it("combines with the exploded view and returns to rest when the mode ends", () => {
    const { rerender } = render(element(true));
    const rest = snapshot();
    act(() => playback().step(1));
    const moved = node("Engine_Piston_1").position.y;
    rerender(element(true, 1));
    expect(node("Engine_Piston_1").position.y).toBeCloseTo(moved + 0.45, 9);
    rerender(element(false, 0));
    expect(snapshot()).toEqual(rest);
  });
});
