import { Group, Object3D, Vector3 } from "three";
import { afterEach, describe, expect, it } from "vitest";
import manifest from "../../../../../../packages/ivf-examples/ae86-demo/vehicle.ivf.json";
import { buildArticulatedParts, rotateAboutPivot, type ArticulatedPart } from "../articulation";
import { buildAe86Demo } from "../procedural/ae86Demo";
import { createArticulationController } from "./articulator";

const models: Array<{ dispose(): void }> = [];
afterEach(() => {
  while (models.length) models.pop()!.dispose();
});

function demo() {
  const model = buildAe86Demo();
  models.push(model);
  return model;
}

function node(root: Object3D, name: string): Object3D {
  const found = root.getObjectByName(name);
  if (!found) throw new Error(`missing node ${name}`);
  return found;
}

function snapshot(root: Object3D) {
  return root.children.map((c) => ({
    name: c.name,
    position: c.position.toArray(),
    quaternion: c.quaternion.toArray(),
  }));
}

describe("createArticulationController", () => {
  it("finds every moving part of the ae86-demo package in the procedural model", () => {
    const model = demo();
    const parts = buildArticulatedParts(manifest);
    const controller = createArticulationController(model.root, parts);
    expect([...controller.partIds].sort()).toEqual(parts.map((p) => p.id).sort());
    expect(controller.partIds).toContain("hood");
    expect(controller.partIds).toContain("door-left");
  });

  it("explodes each node along its IVF offset and restores it exactly at factor 0", () => {
    const model = demo();
    const rest = snapshot(model.root);
    const controller = createArticulationController(model.root, buildArticulatedParts(manifest));
    const head = node(model.root, "Engine_Head");
    const restHead = head.position.clone();

    controller.apply(1, {});
    expect(head.position.x).toBeCloseTo(restHead.x);
    expect(head.position.y).toBeCloseTo(restHead.y + 0.8);
    expect(head.position.z).toBeCloseTo(restHead.z);

    controller.apply(0.5, {});
    expect(head.position.y).toBeCloseTo(restHead.y + 0.4);

    controller.apply(0, {});
    expect(snapshot(model.root)).toEqual(rest);
  });

  it("opens the hood about its declared pivot and closes it back", () => {
    const model = demo();
    const rest = snapshot(model.root);
    const parts = buildArticulatedParts(manifest);
    const hoodPart = parts.find((p) => p.id === "hood")!;
    const controller = createArticulationController(model.root, parts);
    const hood = node(model.root, "Body_Hood");
    const mesh = hood.children[0]!;
    model.root.updateMatrixWorld(true);
    const restWorld = mesh.getWorldPosition(new Vector3()).toArray() as [number, number, number];

    controller.apply(0, { hood: 1 });
    model.root.updateMatrixWorld(true);
    const opened = mesh.getWorldPosition(new Vector3()).toArray();
    const angle = (hoodPart.hinge!.angleDeg * Math.PI) / 180;
    const expected = rotateAboutPivot(restWorld, hoodPart.hinge!.pivot, hoodPart.hinge!.axis, angle);
    opened.forEach((v, i) => expect(v).toBeCloseTo(expected[i]!, 6));
    expect(hood.quaternion.toArray()).not.toEqual(rest.find((r) => r.name === "Body_Hood")!.quaternion);

    controller.apply(0, { hood: 0 });
    expect(snapshot(model.root)).toEqual(rest);
  });

  it("combines openings and explode, and dispose() returns every node to rest", () => {
    const model = demo();
    const rest = snapshot(model.root);
    const controller = createArticulationController(model.root, buildArticulatedParts(manifest));
    controller.apply(0.8, { hood: 1, "door-left": 0.5, "door-right": 1 });
    expect(snapshot(model.root)).not.toEqual(rest);
    controller.dispose();
    expect(snapshot(model.root)).toEqual(rest);
    // After dispose, apply is a no-op.
    controller.apply(1, { hood: 1 });
    expect(snapshot(model.root)).toEqual(rest);
    controller.dispose();
  });

  it("never accumulates: the same inputs always give the same pose", () => {
    const model = demo();
    const controller = createArticulationController(model.root, buildArticulatedParts(manifest));
    controller.apply(0.6, { "door-left": 1 });
    const once = snapshot(model.root);
    for (let i = 0; i < 5; i++) controller.apply(0.6, { "door-left": 1 });
    expect(snapshot(model.root)).toEqual(once);
  });

  it("ignores parts whose node is missing and nodes claimed twice", () => {
    const root = new Group();
    const a = new Object3D();
    a.name = "A";
    a.position.set(1, 0, 0);
    root.add(a);
    const parts: ArticulatedPart[] = [
      { id: "a", nodeName: "A", explodeOffset: [0, 1, 0], hinge: null },
      { id: "a-again", nodeName: "A", explodeOffset: [5, 5, 5], hinge: null },
      { id: "ghost", nodeName: "Missing", explodeOffset: [1, 1, 1], hinge: null },
    ];
    const controller = createArticulationController(root, parts);
    expect(controller.partIds).toEqual(["a"]);
    controller.apply(1, {});
    expect(a.position.toArray()).toEqual([1, 1, 0]);
  });
});
