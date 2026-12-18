import { describe, expect, it } from "vitest";
import manifest from "../../../../../packages/ivf-examples/ae86-demo/vehicle.ivf.json";
import {
  allOpen,
  approach,
  buildArticulatedParts,
  computeExplodedPosition,
  computePartPose,
  hingeAngle,
  rotateAboutPivot,
  stepOpenings,
  toggledGroupOpenings,
  type Vec3,
} from "./articulation";

const close = (actual: readonly number[], expected: readonly number[], digits = 9) => {
  expect(actual).toHaveLength(expected.length);
  actual.forEach((v, i) => expect(v).toBeCloseTo(expected[i]!, digits));
};

describe("computeExplodedPosition", () => {
  const base: Vec3 = [1, 2, 3];
  const offset: Vec3 = [0, 0.8, -0.4];

  it("factor 0 returns the exact rest position (reversible)", () => {
    expect(computeExplodedPosition(base, offset, 0)).toEqual([1, 2, 3]);
  });

  it("factor 1 adds the full offset and intermediate factors are linear", () => {
    close(computeExplodedPosition(base, offset, 1), [1, 2.8, 2.6]);
    close(computeExplodedPosition(base, offset, 0.5), [1, 2.4, 2.8]);
    close(computeExplodedPosition(base, offset, 0.25), [1, 2.2, 2.9]);
  });

  it("clamps the factor to 0..1 and treats non-finite factors as 0", () => {
    close(computeExplodedPosition(base, offset, 7), [1, 2.8, 2.6]);
    expect(computeExplodedPosition(base, offset, -3)).toEqual([1, 2, 3]);
    expect(computeExplodedPosition(base, offset, Number.NaN)).toEqual([1, 2, 3]);
    expect(computeExplodedPosition(base, offset, Infinity)).toEqual([1, 2, 3]);
  });

  it("ignores invalid offsets and never mutates or returns its input", () => {
    expect(computeExplodedPosition(base, null, 1)).toEqual([1, 2, 3]);
    expect(computeExplodedPosition(base, [1, 2], 1)).toEqual([1, 2, 3]);
    expect(computeExplodedPosition(base, [1, Number.NaN, 0], 1)).toEqual([1, 2, 3]);
    const out = computeExplodedPosition(base, offset, 0);
    expect(out).not.toBe(base);
    expect(base).toEqual([1, 2, 3]);
  });

  it("explode then back to 0 is the identity for many steps", () => {
    let pos: Vec3 = base;
    for (const f of [0.1, 0.7, 1, 0.33, 0]) pos = computeExplodedPosition(base, offset, f);
    expect(pos).toEqual(base);
  });
});

describe("rotateAboutPivot / hingeAngle", () => {
  it("rotates about each axis through the pivot (right-handed)", () => {
    close(rotateAboutPivot([1, 0, 0], [0, 0, 0], "z", Math.PI / 2), [0, 1, 0]);
    close(rotateAboutPivot([0, 1, 0], [0, 0, 0], "x", Math.PI / 2), [0, 0, 1]);
    close(rotateAboutPivot([0, 0, 1], [0, 0, 0], "y", Math.PI / 2), [1, 0, 0]);
    close(rotateAboutPivot([2, 1, 0], [1, 1, 0], "y", Math.PI), [0, 1, 0]);
  });

  it("a point on the pivot does not move; angle 0 is the identity", () => {
    close(rotateAboutPivot([0, 1, 0.75], [0, 1, 0.75], "x", 1.2), [0, 1, 0.75]);
    expect(rotateAboutPivot([3, 4, 5], [0, 0, 0], "x", 0)).toEqual([3, 4, 5]);
  });

  it("scales the declared angle by the opening factor", () => {
    const hinge = { pivot: [0, 0, 0] as Vec3, axis: "x" as const, angleDeg: -60 };
    expect(hingeAngle(hinge, 0)).toBe(0);
    expect(hingeAngle(hinge, 1)).toBeCloseTo(-Math.PI / 3);
    expect(hingeAngle(hinge, 0.5)).toBeCloseTo(-Math.PI / 6);
    expect(hingeAngle(hinge, 4)).toBeCloseTo(-Math.PI / 3);
    expect(hingeAngle(null, 1)).toBe(0);
  });
});

describe("computePartPose", () => {
  const door = {
    id: "door-left",
    nodeName: "Door",
    explodeOffset: [0.8, 0, 0] as Vec3,
    hinge: { pivot: [0, 0, 0] as Vec3, axis: "y" as const, angleDeg: 90 },
  };

  it("rest (0, 0) gives the rest position and no rotation", () => {
    const pose = computePartPose(door, [0, 0.6, 0.55], 0, 0);
    expect(pose.position).toEqual([0, 0.6, 0.55]);
    expect(pose.rotation.angle).toBe(0);
  });

  it("applies the hinge about the pivot, then the explode offset", () => {
    const pose = computePartPose(door, [0, 0, 1], 1, 1);
    // [0,0,1] rotated 90° about +Y through the origin → [1,0,0], then +0.8 on X.
    close(pose.position, [1.8, 0, 0]);
    expect(pose.rotation.axis).toBe("y");
    expect(pose.rotation.angle).toBeCloseTo(Math.PI / 2);
  });

  it("parts without a hinge only translate", () => {
    const pose = computePartPose({ ...door, hinge: null }, [0, 0, 1], 0.5, 1);
    close(pose.position, [0.4, 0, 1]);
    expect(pose.rotation.angle).toBe(0);
  });
});

describe("buildArticulatedParts", () => {
  it("derives the moving parts of the ae86-demo package", () => {
    const parts = buildArticulatedParts(manifest);
    const byId = new Map(parts.map((p) => [p.id, p]));
    // Body shell and engine block have a zero offset and no hinge: they never move.
    expect(byId.has("body-shell")).toBe(false);
    expect(byId.get("hood")).toMatchObject({
      nodeName: "Body_Hood",
      explodeOffset: [0, 0.8, 0.3],
      hinge: { pivot: [0, 1.0, 0.75], axis: "x", angleDeg: -55 },
    });
    expect(byId.get("crankshaft")).toMatchObject({ explodeOffset: [0, -0.6, 0], hinge: null });
    for (const part of parts) expect(part.nodeName.length).toBeGreaterThan(0);
  });

  it("ignores invalid input, components without nodeName, undeclared systems and bad hinges", () => {
    expect(buildArticulatedParts(null)).toEqual([]);
    expect(buildArticulatedParts({})).toEqual([]);
    const systems = [{ id: "body", kind: "body" }];
    const parts = buildArticulatedParts({
      systems,
      components: [
        { id: "a", system: "body", explodeOffset: [1, 0, 0] },
        { id: "b", system: "ghost", nodeName: "B", explodeOffset: [1, 0, 0] },
        {
          id: "door-x",
          system: "body",
          nodeName: "D",
          explodeOffset: [0, 0, 0],
          interactions: [{ type: "open", hinge: { pivot: [0, 0, 0], axis: "w", angleDeg: 30 } }],
        },
        {
          id: "hood",
          system: "body",
          nodeName: "H",
          interactions: [{ type: "open", hinge: { pivot: [0, 1, 0], axis: "x", angleDeg: -40 } }],
        },
      ],
    });
    expect(parts).toEqual([
      { id: "hood", nodeName: "H", explodeOffset: [0, 0, 0], hinge: { pivot: [0, 1, 0], axis: "x", angleDeg: -40 } },
    ]);
  });
});

describe("openings animation helpers", () => {
  it("approach moves at most rate × dt and snaps under reduced motion", () => {
    expect(approach(0, 1, 0.1, 2)).toBeCloseTo(0.2);
    expect(approach(1, 0, 0.1, 2)).toBeCloseTo(0.8);
    expect(approach(0.95, 1, 0.1, 2)).toBe(1);
    expect(approach(0, 1, 0.1, Infinity)).toBe(1);
    // Large frame gaps are capped (no jump after a background tab).
    expect(approach(0, 1, 5, 2)).toBeCloseTo(0.2);
    expect(approach(0, 1, Number.NaN, 2)).toBe(0);
  });

  it("stepOpenings advances every id towards its target and reports done/changed", () => {
    const first = stepOpenings({}, { hood: 1 }, ["hood", "door-left"], 0.1, 5);
    expect(first.values).toEqual({ hood: 0.5, "door-left": 0 });
    expect(first.changed).toBe(true);
    expect(first.done).toBe(false);
    const second = stepOpenings(first.values, { hood: 1 }, ["hood", "door-left"], 0.1, 5);
    expect(second.values.hood).toBe(1);
    expect(second.done).toBe(true);
    const idle = stepOpenings(second.values, { hood: 1 }, ["hood", "door-left"], 0.1, 5);
    expect(idle.changed).toBe(false);
  });

  it("group toggles open all unless all are fully open", () => {
    const ids = ["door-left", "door-right"];
    expect(allOpen({}, [])).toBe(false);
    expect(toggledGroupOpenings({}, ids)).toEqual({ "door-left": 1, "door-right": 1 });
    expect(toggledGroupOpenings({ "door-left": 1 }, ids)).toEqual({ "door-left": 1, "door-right": 1 });
    expect(toggledGroupOpenings({ "door-left": 1, "door-right": 1 }, ids)).toEqual({ "door-left": 0, "door-right": 0 });
  });
});
