import { describe, expect, it } from "vitest";
import manifest from "../../../../../packages/ivf-examples/ae86-demo/vehicle.ivf.json";
import {
  CYCLE_ANGLE,
  DEFAULT_CYCLE_SECONDS,
  crankSliderPose,
  cylinderCycleAngle,
  type EngineParams,
  type EngineParamsSource,
  getEngineParams,
  getEngineState,
  normalizeCycleAngle,
  pistonPosition,
  strokeAt,
  valveLift,
} from "./engineKinematics";
import { AE86_DEMO_ENGINE } from "./procedural/ae86Demo";

/** Absolute tolerance of every numeric check (scene units, radians or normalised lift). */
const TOLERANCE = 1e-9;
const deg = (degrees: number) => (degrees * Math.PI) / 180;

function expectClose(actual: number, expected: number) {
  expect(Math.abs(actual - expected), `${actual} ≈ ${expected}`).toBeLessThanOrEqual(TOLERANCE);
}

const params = getEngineParams(manifest) as EngineParams;
const { crankRadius: r, rodLength: l } = params;

describe("getEngineParams", () => {
  const valid = { cylinders: 4, firingOrder: [1, 3, 4, 2], crankRadius: 0.04, rodLength: 0.13 };
  const source = (change: Record<string, unknown> = {}) =>
    ({ animations: [{ type: "four-stroke-cycle", params: { ...valid, ...change } }] }) as EngineParamsSource;

  it("reads the demonstration package and marks the values as demonstrative", () => {
    expect(params).toEqual({ ...valid, cycleSeconds: 2, axis: "z", demonstrative: true });
  });

  it("uses values from the manifest instead of fixed ones", () => {
    expect(getEngineParams(source({ crankRadius: 0.05, rodLength: 0.2, cycleSeconds: 5, axis: "x" }))).toMatchObject({
      crankRadius: 0.05,
      rodLength: 0.2,
      cycleSeconds: 5,
      axis: "x",
    });
  });

  it("falls back to the default pace when cycleSeconds is omitted", () => {
    expect(getEngineParams(source())?.cycleSeconds).toBe(DEFAULT_CYCLE_SECONDS);
  });

  it("returns null when no four-stroke animation is declared", () => {
    expect(getEngineParams(null)).toBeNull();
    expect(getEngineParams({})).toBeNull();
    expect(getEngineParams({ animations: [{ type: "crank-rotation" }] })).toBeNull();
    expect(getEngineParams({ animations: [{ type: "four-stroke-cycle" }] })).toBeNull();
  });

  it.each([
    ["rod not longer than the crank radius", { rodLength: 0.04 }],
    ["zero crank radius", { crankRadius: 0 }],
    ["non-finite rod", { rodLength: Number.NaN }],
    ["fractional cylinder count", { cylinders: 3.5 }],
    ["incomplete firing order", { firingOrder: [1, 3, 4] }],
    ["repeated cylinder", { firingOrder: [1, 3, 3, 2] }],
    ["cylinder out of range", { firingOrder: [1, 3, 5, 2] }],
  ])("returns null for %s", (_name, change) => {
    expect(getEngineParams(source(change))).toBeNull();
  });
});

describe("piston position", () => {
  it("reaches l + r at TDC and l − r at BDC (stroke = 2r)", () => {
    expectClose(pistonPosition(0, r, l), l + r);
    expectClose(pistonPosition(Math.PI, r, l), l - r);
    expectClose(pistonPosition(2 * Math.PI, r, l), l + r);
  });

  it("matches hand-computed values", () => {
    // r = 3, l = 5 at 90°: √(25 − 9) = 4 (3-4-5 triangle).
    expectClose(pistonPosition(deg(90), 3, 5), 4);
    // r = 1, l = 2 at 60°: 0.5 + √(4 − 0.75).
    expectClose(pistonPosition(deg(60), 1, 2), 0.5 + Math.sqrt(3.25));
  });

  it("keeps the rod length constant and the piston within its stroke", () => {
    for (let d = 0; d < 720; d += 5) {
      const { pinY, crankpin } = crankSliderPose(deg(d), r, l);
      expectClose(Math.hypot(crankpin[0], pinY - crankpin[1]), l);
      expect(pinY).toBeGreaterThanOrEqual(l - r - TOLERANCE);
      expect(pinY).toBeLessThanOrEqual(l + r + TOLERANCE);
    }
  });

  it("rejects impossible geometry", () => {
    expect(() => pistonPosition(0, 0.2, 0.1)).toThrow(RangeError);
    expect(() => pistonPosition(Number.POSITIVE_INFINITY, r, l)).toThrow(RangeError);
  });
});

describe("cycle phases", () => {
  it("wraps angles into [0, 720°)", () => {
    expectClose(normalizeCycleAngle(deg(-180)), deg(540));
    expectClose(normalizeCycleAngle(deg(900)), deg(180));
    expect(normalizeCycleAngle(CYCLE_ANGLE)).toBe(0);
    expect(normalizeCycleAngle(-1e-12)).toBe(0);
    expect(() => normalizeCycleAngle(Number.NaN)).toThrow(RangeError);
  });

  it.each([
    [0, "intake", 0],
    [90, "intake", 0.5],
    [180, "compression", 0],
    [360, "power", 0],
    [450, "power", 0.5],
    [540, "exhaust", 0],
    [720, "intake", 0],
    [-90, "exhaust", 0.5],
  ] as const)("%i° is %s", (degrees, stroke, progress) => {
    const result = strokeAt(deg(degrees));
    expect(result.stroke).toBe(stroke);
    expectClose(result.progress, progress);
  });

  it("starts the power strokes in the order 1-3-4-2, 180° apart", () => {
    const starts = [1, 2, 3, 4].map((cylinder) => {
      const degrees = Array.from({ length: 720 }, (_, d) => d).filter(
        (d) =>
          strokeAt(cylinderCycleAngle(deg(d), cylinder, params.firingOrder)).stroke === "power" &&
          strokeAt(cylinderCycleAngle(deg(d - 1), cylinder, params.firingOrder)).stroke === "compression",
      );
      expect(degrees).toHaveLength(1);
      return { cylinder, start: degrees[0]! };
    });
    // Order as seen from the ignition of cylinder 1 (360°).
    const sinceFirst = starts
      .map(({ cylinder, start }) => ({ cylinder, after: (start - 360 + 720) % 720 }))
      .sort((a, b) => a.after - b.after);
    expect(sinceFirst).toEqual([
      { cylinder: 1, after: 0 },
      { cylinder: 3, after: 180 },
      { cylinder: 4, after: 360 },
      { cylinder: 2, after: 540 },
    ]);
  });

  it("rejects a cylinder missing from the firing order", () => {
    expect(() => cylinderCycleAngle(0, 5, params.firingOrder)).toThrow(RangeError);
  });
});

describe("valve lift (simplified cam)", () => {
  it("peaks mid-stroke and is closed at the dead centres", () => {
    expectClose(valveLift(deg(90), "intake"), 1);
    expectClose(valveLift(deg(45), "intake"), 0.5);
    expectClose(valveLift(deg(630), "exhaust"), 1);
    for (const d of [0, 180, 360, 540, 720]) {
      expectClose(valveLift(deg(d), "intake"), 0);
      expectClose(valveLift(deg(d), "exhaust"), 0);
    }
  });

  it("opens each valve only in its own stroke", () => {
    for (let d = 1; d < 720; d += 7) {
      const intake = valveLift(deg(d), "intake");
      const exhaust = valveLift(deg(d), "exhaust");
      if (d < 180) expect(intake).toBeGreaterThan(0);
      else expectClose(intake, 0);
      if (d > 540) expect(exhaust).toBeGreaterThan(0);
      else expectClose(exhaust, 0);
      expect(Math.max(intake, exhaust)).toBeLessThanOrEqual(1);
    }
  });
});

describe("getEngineState", () => {
  it("has the four cylinders in four different strokes", () => {
    const state = getEngineState(deg(90), params);
    expect(state.cylinders.map((c) => [c.cylinder, c.stroke])).toEqual([
      [1, "intake"],
      [2, "compression"],
      [3, "exhaust"],
      [4, "power"],
    ]);
    expectClose(state.cylinders[0]!.intakeLift, 1);
    expectClose(state.cylinders[2]!.exhaustLift, 1);
  });

  it("moves pistons 1/4 and 2/3 in pairs, attached to the demo crankshaft", () => {
    for (let d = 0; d <= 720; d += 15) {
      const { cylinders } = getEngineState(deg(d), params);
      expectClose(cylinders[0]!.pinY, cylinders[3]!.pinY);
      expectClose(cylinders[1]!.pinY, cylinders[2]!.pinY);
      cylinders.forEach((cylinder, i) => {
        const expected = crankSliderPose(deg(d) + AE86_DEMO_ENGINE.crankPhases[i]!, r, l);
        expectClose(cylinder.pinY, expected.pinY);
        expectClose(cylinder.crankpin[0], expected.crankpin[0]);
        expectClose(cylinder.crankpin[1], expected.crankpin[1]);
        expectClose(cylinder.rodAngle, expected.rodAngle);
      });
    }
  });

  it("turns the camshafts at half the crankshaft speed", () => {
    const state = getEngineState(deg(300), params);
    expectClose(state.crankRotation, deg(-300));
    expectClose(state.camRotation, deg(-150));
  });

  it("repeats every 720°", () => {
    const a = getEngineState(deg(50), params);
    const b = getEngineState(deg(50 + 720 * 3), params);
    a.cylinders.forEach((cylinder, i) => {
      expect(b.cylinders[i]!.stroke).toBe(cylinder.stroke);
      expectClose(b.cylinders[i]!.pinY, cylinder.pinY);
      expectClose(b.cylinders[i]!.intakeLift, cylinder.intakeLift);
    });
  });
});
