import { beforeEach, describe, expect, it } from "vitest";
import manifest from "../../../../../packages/ivf-examples/ae86-demo/vehicle.ivf.json";
import { buildArticulatedParts } from "./articulation";
import {
  computeEngineMotions,
  DEFAULT_PLAYBACK_SPEED,
  type EngineAnimation,
  type EngineAnimationSource,
  getEngineAnimation,
  STEP_ANGLE,
  useEnginePlaybackStore,
  withEngineParts,
} from "./engineAnimation";
import { CYCLE_ANGLE, type EngineAxis } from "./engineKinematics";

/** Decimal digits checked by toBeCloseTo (absolute tolerance 5e-10). */
const DIGITS = 9;

const animation = getEngineAnimation(manifest) as EngineAnimation;
const declared = manifest.animations[0]!;
const withAnimation = (change: Record<string, unknown>) =>
  ({ ...manifest, animations: [{ ...declared, ...change }] }) as EngineAnimationSource;

describe("getEngineAnimation", () => {
  it("recognises pistons, rods, crankshaft and camshafts of the example package", () => {
    expect(animation.parts.map((p) => p.id)).toEqual(declared.targets);
    expect(animation.parts.find((p) => p.id === "piston-3")).toEqual({
      id: "piston-3",
      nodeName: "Engine_Piston_3",
      role: "piston",
      cylinder: 3,
    });
    expect(animation.parts.find((p) => p.id === "camshaft-intake")).toMatchObject({ role: "camshaft", cylinder: null });
    expect([...animation.isolatableIds].sort()).toEqual([...declared.targets].sort());
  });

  it("is unavailable without a usable four-stroke animation", () => {
    expect(getEngineAnimation(null)).toBeNull();
    expect(getEngineAnimation({ systems: manifest.systems, components: manifest.components })).toBeNull();
    expect(getEngineAnimation(withAnimation({ type: "crank-rotation" }))).toBeNull();
    expect(getEngineAnimation(withAnimation({ targets: ["ghost"] }))).toBeNull();
    expect(getEngineAnimation(withAnimation({ params: { ...declared.params, rodLength: 0.01 } }))).toBeNull();
    expect(getEngineAnimation(withAnimation({ targets: ["engine-block"] }))).toBeNull();
  });

  it("ignores targets that are not moving parts", () => {
    const result = getEngineAnimation(withAnimation({ targets: ["engine-block", "crankshaft"] }));
    expect(result?.parts.map((p) => p.id)).toEqual(["crankshaft"]);
  });
});

describe("withEngineParts", () => {
  it("adds only the engine parts that do not already move", () => {
    const parts = buildArticulatedParts(manifest);
    expect(withEngineParts(parts, animation)).toBe(parts);
    expect(withEngineParts(parts, null)).toBe(parts);
    const without = parts.filter((p) => p.id !== "piston-1");
    const merged = withEngineParts(without, animation);
    expect(merged).toHaveLength(parts.length);
    expect(merged.at(-1)).toEqual({
      id: "piston-1",
      nodeName: "Engine_Piston_1",
      explodeOffset: [0, 0, 0],
      hinge: null,
    });
  });
});

describe("computeEngineMotions", () => {
  it("leaves every part at rest at crank angle 0", () => {
    for (const { translation, angle } of computeEngineMotions(0, animation).values()) {
      for (const value of [...translation, angle]) expect(value).toBeCloseTo(0, DIGITS);
    }
  });

  it("moves pistons 1/4 down and 2/3 up by one stroke after half a turn", () => {
    const motions = computeEngineMotions(Math.PI, animation);
    const stroke = 2 * animation.params.crankRadius;
    for (const [id, expected] of [
      ["piston-1", -stroke],
      ["piston-4", -stroke],
      ["piston-2", stroke],
      ["piston-3", stroke],
    ] as const) {
      expect(motions.get(id)!.translation[1]).toBeCloseTo(expected, DIGITS);
      expect(motions.get(id)!.angle).toBe(0);
    }
    expect(motions.get("crankshaft")!.angle).toBeCloseTo(-Math.PI, DIGITS);
    expect(motions.get("camshaft-exhaust")!.angle).toBeCloseTo(-Math.PI / 2, DIGITS);
  });

  it.each(["x", "y", "z"] as EngineAxis[])("keeps the motion perpendicular to a crankshaft along %s", (axis) => {
    const turned = { ...animation, params: { ...animation.params, axis } };
    const along = { x: 0, y: 1, z: 2 }[axis];
    const rod = computeEngineMotions(1, turned).get("rod-1")!;
    expect(rod.axis).toBe(axis);
    expect(rod.translation[along]).toBeCloseTo(0, DIGITS);
    const reference = computeEngineMotions(1, animation).get("rod-1")!;
    expect(Math.hypot(...rod.translation)).toBeCloseTo(Math.hypot(...reference.translation), DIGITS);
  });
});

describe("playback store", () => {
  const store = () => useEnginePlaybackStore.getState();
  beforeEach(() => {
    store().stop();
    store().setSpeed(DEFAULT_PLAYBACK_SPEED);
  });

  it("starts at the beginning of the cycle, playing or paused", () => {
    store().step(1);
    store().start(true);
    expect(store()).toMatchObject({ angle: 0, playing: true });
    store().start(false);
    expect(store()).toMatchObject({ angle: 0, playing: false });
  });

  it("advances in proportion to the speed, only while playing", () => {
    store().advance(0.05, 2);
    expect(store().angle).toBe(0);
    store().start(true);
    store().setSpeed(1);
    store().advance(0.05, 2);
    expect(store().angle).toBeCloseTo(CYCLE_ANGLE * 0.025, DIGITS);
    store().start(true);
    store().setSpeed(0.25);
    store().advance(0.05, 2);
    expect(store().angle).toBeCloseTo((CYCLE_ANGLE * 0.025) / 4, DIGITS);
  });

  it("limits long frames and wraps at the end of the cycle", () => {
    store().start(true);
    store().setSpeed(1);
    store().advance(30, 2);
    expect(store().angle).toBeCloseTo(CYCLE_ANGLE * 0.05, DIGITS);
    for (let i = 0; i < 40; i++) store().advance(0.1, 2);
    expect(store().angle).toBeGreaterThanOrEqual(0);
    expect(store().angle).toBeLessThan(CYCLE_ANGLE);
  });

  it("ignores speeds outside the offered list", () => {
    store().setSpeed(4);
    expect(store().speed).toBe(DEFAULT_PLAYBACK_SPEED);
  });

  it("steps on a 45° grid in both directions and pauses", () => {
    store().start(true);
    store().setSpeed(1);
    store().advance(0.01, 2);
    store().step(1);
    expect(store().playing).toBe(false);
    expect(store().angle).toBeCloseTo(STEP_ANGLE, DIGITS);
    store().step(1);
    expect(store().angle).toBeCloseTo(2 * STEP_ANGLE, DIGITS);
    store().step(-1);
    store().step(-1);
    expect(store().angle).toBeCloseTo(0, DIGITS);
    store().step(-1);
    expect(store().angle).toBeCloseTo(CYCLE_ANGLE - STEP_ANGLE, DIGITS);
    store().step(1);
    expect(store().angle).toBe(0);
  });
});
