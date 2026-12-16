import { describe, expect, it } from "vitest";
import { AE86_DEMO_ROOT_NAME } from "../procedural/ae86Demo";
import { createViewerModel, isSupportedModelPath, proceduralIdOf } from "./models";
import { DPR_RANGE, dprForFactor, maxDprFor, prefersReducedMotion, REDUCED_MOTION_QUERY } from "./quality";

describe("adaptive DPR", () => {
  it("never leaves the [1, 2] range", () => {
    for (const device of [undefined, Number.NaN, 0.5, 1, 1.5, 2, 3, 4]) {
      for (const factor of [-1, 0, 0.25, 0.5, 0.75, 1, 5, Number.NaN]) {
        const dpr = dprForFactor(factor, device);
        expect(dpr).toBeGreaterThanOrEqual(DPR_RANGE[0]);
        expect(dpr).toBeLessThanOrEqual(DPR_RANGE[1]);
      }
    }
  });

  it("maps the PerformanceMonitor factor linearly onto the device range, quantized", () => {
    expect(dprForFactor(0, 3)).toBe(1);
    expect(dprForFactor(1, 3)).toBe(2);
    expect(dprForFactor(0.5, 2)).toBe(1.5);
    expect(dprForFactor(0.6, 2)).toBe(1.5);
    expect(dprForFactor(1, 1.5)).toBe(1.5);
    expect(dprForFactor(1, 1)).toBe(1);
  });

  it("caps the device DPR at 2 and floors it at 1", () => {
    expect(maxDprFor(3)).toBe(2);
    expect(maxDprFor(0.75)).toBe(1);
    expect(maxDprFor(undefined)).toBe(1);
  });
});

describe("prefersReducedMotion", () => {
  it("reads the media query and is false when it cannot be detected", () => {
    const queries: string[] = [];
    const reduce = {
      matchMedia: (q: string) => {
        queries.push(q);
        return { matches: true };
      },
    };
    expect(prefersReducedMotion(reduce)).toBe(true);
    expect(queries).toEqual([REDUCED_MOTION_QUERY]);
    expect(prefersReducedMotion({ matchMedia: () => ({ matches: false }) })).toBe(false);
    expect(prefersReducedMotion({})).toBe(false);
    expect(prefersReducedMotion(undefined)).toBe(false);
    expect(
      prefersReducedMotion({
        matchMedia: () => {
          throw new Error("blocked");
        },
      }),
    ).toBe(false);
  });
});

describe("viewer models", () => {
  it("builds the procedural demonstration model and releases it", () => {
    expect(proceduralIdOf("procedural:ae86-demo")).toBe("ae86-demo");
    const model = createViewerModel("procedural:ae86-demo");
    expect(model).not.toBeNull();
    expect(model!.root.name).toBe(AE86_DEMO_ROOT_NAME);
    expect(model!.root.userData.demonstration).toBe(true);
    expect(() => {
      model!.dispose();
      model!.dispose();
    }).not.toThrow();
  });

  it("builds independent instances", () => {
    const a = createViewerModel("procedural:ae86-demo")!;
    const b = createViewerModel("procedural:ae86-demo")!;
    expect(a.root).not.toBe(b.root);
    a.dispose();
    b.dispose();
  });

  it.each([
    "procedural:unknown",
    "procedural:__proto__",
    "procedural:constructor",
    "procedural:",
    "models/car.glb",
    "https://example.com/car.glb",
    "",
    undefined,
    42,
  ])("does not load unsupported asset path %s", (path) => {
    expect(isSupportedModelPath(path)).toBe(false);
    expect(createViewerModel(path)).toBeNull();
  });
});
