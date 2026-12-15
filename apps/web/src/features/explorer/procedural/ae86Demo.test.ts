import { afterEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Box3, type BufferGeometry, Mesh, type Object3D, Vector3 } from "three";
import {
  AE86_DEMO_ENGINE,
  AE86_DEMO_HINGE_PIVOTS,
  AE86_DEMO_NODE_NAMES,
  AE86_DEMO_PROCEDURAL_ID,
  AE86_DEMO_ROOT_NAME,
  buildAe86Demo,
  crankSliderPose,
  type Ae86DemoModel,
  type Ae86DemoNodeName,
} from "./ae86Demo";

interface Hinge {
  pivot: [number, number, number];
  axis: "x" | "y" | "z";
  angleDeg: number;
}
interface ManifestSubset {
  components: Array<{
    id: string;
    nodeName: string;
    explodeOffset?: [number, number, number];
    interactions?: Array<{ type: string; hinge?: Hinge }>;
  }>;
  animations: Array<{ type: string; params?: { crankRadius?: number; rodLength?: number; cylinders?: number } }>;
  assets: Array<{ path: string; demonstration?: boolean }>;
}

const here = dirname(fileURLToPath(import.meta.url));
const manifest = JSON.parse(
  readFileSync(join(here, "../../../../../../packages/ivf-examples/ae86-demo/vehicle.ivf.json"), "utf8"),
) as ManifestSubset;

const built: Ae86DemoModel[] = [];
function build(): Ae86DemoModel {
  const model = buildAe86Demo();
  built.push(model);
  return model;
}
afterEach(() => {
  while (built.length) built.pop()!.dispose();
});

function meshesOf(object: Object3D): Mesh[] {
  const meshes: Mesh[] = [];
  object.traverse((o) => {
    if (o instanceof Mesh) meshes.push(o);
  });
  return meshes;
}

function node(model: Ae86DemoModel, name: Ae86DemoNodeName): Object3D {
  const found = model.nodes.get(name);
  if (!found) throw new Error(`missing node ${name}`);
  return found;
}

function hingeOf(componentId: string): Hinge {
  const component = manifest.components.find((c) => c.id === componentId);
  const hinge = component?.interactions?.find((i) => i.type === "open")?.hinge;
  if (!hinge) throw new Error(`no hinge for ${componentId}`);
  return hinge;
}

function worldBox(object: Object3D): Box3 {
  object.updateWorldMatrix(true, true);
  return new Box3().setFromObject(object);
}

function open(object: Object3D, hinge: Hinge): void {
  object.rotation[hinge.axis] = (hinge.angleDeg * Math.PI) / 180;
}

describe("ae86Demo — IVF node mapping", () => {
  it("has exactly one node per IVF component nodeName, and nothing else named like a component", () => {
    const model = build();
    const manifestNames = manifest.components.map((c) => c.nodeName).sort();
    expect([...AE86_DEMO_NODE_NAMES].sort()).toEqual(manifestNames);
    for (const name of manifestNames) {
      expect(model.root.getObjectsByProperty("name", name)).toHaveLength(1);
    }
    expect([...model.nodes.keys()].sort()).toEqual(manifestNames);
  });

  it("puts every component node directly under an untransformed root", () => {
    const model = build();
    expect(model.root.name).toBe(AE86_DEMO_ROOT_NAME);
    expect(model.root.position.toArray()).toEqual([0, 0, 0]);
    expect(model.root.rotation.toArray().slice(0, 3)).toEqual([0, 0, 0]);
    for (const n of model.nodes.values()) expect(n.parent).toBe(model.root);
  });

  it("matches the procedural asset declared by the package and is flagged as demonstration", () => {
    const model = build();
    const asset = manifest.assets.find((a) => a.path === `procedural:${AE86_DEMO_PROCEDURAL_ID}`);
    expect(asset?.demonstration).toBe(true);
    expect(model.root.userData).toMatchObject({ procedural: "ae86-demo", demonstration: true });
  });

  it("tags nodes and meshes with the owning nodeName for picking, and records the rest pose", () => {
    const model = build();
    for (const [name, n] of model.nodes) {
      expect(n.userData.ivfNodeName).toBe(name);
      expect(n.userData.restPosition).toEqual(n.position.toArray());
      const meshes = meshesOf(n);
      expect(meshes.length).toBeGreaterThan(0);
      for (const mesh of meshes) {
        expect(mesh.userData.ivfNodeName).toBe(name);
        expect(mesh.name).not.toBe(name);
      }
    }
  });
});

describe("ae86Demo — hinges", () => {
  it("places hood and door nodes exactly on the manifest hinge pivots", () => {
    const model = build();
    const pairs: Array<[string, keyof typeof AE86_DEMO_HINGE_PIVOTS]> = [
      ["hood", "Body_Hood"],
      ["door-left", "Body_Door_Left"],
      ["door-right", "Body_Door_Right"],
    ];
    for (const [id, name] of pairs) {
      expect([...AE86_DEMO_HINGE_PIVOTS[name]]).toEqual(hingeOf(id).pivot);
      expect(node(model, name).position.toArray()).toEqual(hingeOf(id).pivot);
    }
  });

  it("opening the hood with the manifest hinge lifts its front edge", () => {
    const model = build();
    const hood = node(model, "Body_Hood");
    const closed = worldBox(hood);
    expect(closed.max.y).toBeLessThanOrEqual(1.0 + 1e-6);
    open(hood, hingeOf("hood"));
    const opened = worldBox(hood);
    expect(opened.max.y).toBeGreaterThan(1.7);
    // The hinge edge stays at the windshield.
    expect(opened.min.z).toBeGreaterThan(0.6);
  });

  it("opening the doors with the manifest hinges swings them outwards (+X left, -X right)", () => {
    const model = build();
    const left = node(model, "Body_Door_Left");
    const right = node(model, "Body_Door_Right");
    const leftClosed = worldBox(left);
    const rightClosed = worldBox(right);
    expect(leftClosed.max.x).toBeLessThanOrEqual(0.82 + 1e-6);
    expect(rightClosed.min.x).toBeGreaterThanOrEqual(-0.82 - 1e-6);
    open(left, hingeOf("door-left"));
    open(right, hingeOf("door-right"));
    expect(worldBox(left).max.x).toBeGreaterThan(1.5);
    expect(worldBox(left).min.x).toBeGreaterThan(0.6);
    expect(worldBox(right).min.x).toBeLessThan(-1.5);
    expect(worldBox(right).max.x).toBeLessThan(-0.6);
  });

  it("closed doors and hood sit flush with the body (inside the body width)", () => {
    const model = build();
    const body = worldBox(node(model, "Body_Shell"));
    for (const name of ["Body_Hood", "Body_Door_Left", "Body_Door_Right"] as const) {
      const box = worldBox(node(model, name));
      expect(box.min.x).toBeGreaterThanOrEqual(body.min.x - 1e-6);
      expect(box.max.x).toBeLessThanOrEqual(body.max.x + 1e-6);
    }
  });
});

describe("ae86Demo — shared resources (draw calls)", () => {
  it("shares one geometry between the 4 pistons, the 4 rods, the 4 wheels, the 2 doors and the 2 camshafts", () => {
    const model = build();
    const geometriesOf = (names: readonly Ae86DemoNodeName[], part: string) =>
      new Set(names.map((n) => meshesOf(node(model, n)).find((m) => m.name.endsWith(`.${part}`))!.geometry));
    expect(geometriesOf(["Engine_Piston_1", "Engine_Piston_2", "Engine_Piston_3", "Engine_Piston_4"], "piston").size).toBe(1);
    expect(geometriesOf(["Engine_Rod_1", "Engine_Rod_2", "Engine_Rod_3", "Engine_Rod_4"], "rod").size).toBe(1);
    const wheels = ["Wheel_Front_Left", "Wheel_Front_Right", "Wheel_Rear_Left", "Wheel_Rear_Right"] as const;
    expect(geometriesOf(wheels, "tyre").size).toBe(1);
    expect(geometriesOf(wheels, "rim").size).toBe(1);
    expect(geometriesOf(["Body_Door_Left", "Body_Door_Right"], "panel").size).toBe(1);
    expect(geometriesOf(["Engine_Camshaft_Intake", "Engine_Camshaft_Exhaust"], "cam").size).toBe(1);
  });

  it("uses one material per surface role and keeps draw calls and geometries bounded", () => {
    const model = build();
    const meshes = meshesOf(model.root);
    const materials = new Set(meshes.map((m) => m.material));
    const geometries = new Set(meshes.map((m) => m.geometry));
    expect(materials.size).toBeLessThanOrEqual(Object.keys(model.materials).length);
    for (const material of materials) expect(Object.values(model.materials)).toContain(material);
    expect(meshes.length).toBeLessThanOrEqual(36);
    expect(geometries.size).toBeLessThan(meshes.length);
    // Every geometry in use is owned (listed once) so it can be disposed.
    expect(new Set(model.geometries).size).toBe(model.geometries.length);
    for (const geometry of geometries) expect(model.geometries).toContain(geometry);
  });

  it("merges the static body into one mesh per material", () => {
    const model = build();
    const shellMeshes = meshesOf(node(model, "Body_Shell"));
    const materials = shellMeshes.map((m) => m.material);
    expect(new Set(materials).size).toBe(shellMeshes.length);
  });

  it("produces finite, non-empty geometry everywhere", () => {
    const model = build();
    for (const geometry of model.geometries) {
      const position = geometry.getAttribute("position");
      expect(position.count).toBeGreaterThan(0);
      expect(Array.from(position.array as ArrayLike<number>).every(Number.isFinite)).toBe(true);
      geometry.computeBoundingSphere();
      expect(Number.isFinite(geometry.boundingSphere!.radius)).toBe(true);
    }
  });
});

describe("ae86Demo — engine", () => {
  const { crankRadius: r, rodLength: L, origin } = AE86_DEMO_ENGINE;

  it("uses the crank radius and rod length of the four-stroke animation params", () => {
    const anim = manifest.animations.find((a) => a.type === "four-stroke-cycle");
    expect(anim?.params?.crankRadius).toBe(r);
    expect(anim?.params?.rodLength).toBe(L);
    expect(anim?.params?.cylinders).toBe(AE86_DEMO_ENGINE.crankPhases.length);
  });

  it("crankSliderPose follows slider-crank kinematics", () => {
    expect(crankSliderPose(0, r, L).pinY).toBeCloseTo(r + L, 10);
    expect(crankSliderPose(Math.PI, r, L).pinY).toBeCloseTo(L - r, 10);
    const pose = crankSliderPose(0.9, r, L);
    const [px, py] = pose.crankpin;
    // Rod length is preserved between crankpin and wrist pin.
    expect(Math.hypot(px, pose.pinY - py)).toBeCloseTo(L, 10);
    expect(Math.sin(pose.rodAngle) * L).toBeCloseTo(px, 10);
    expect(() => crankSliderPose(0, 0.2, 0.1)).toThrow(RangeError);
    expect(() => crankSliderPose(Number.NaN, r, L)).toThrow(RangeError);
  });

  it("rests with cylinders 1 and 4 at TDC and 2 and 3 at BDC (stroke = 2 × crank radius)", () => {
    const model = build();
    const y = (n: Ae86DemoNodeName) => node(model, n).position.y;
    expect(y("Engine_Piston_1")).toBeCloseTo(origin[1] + r + L, 10);
    expect(y("Engine_Piston_4")).toBeCloseTo(origin[1] + r + L, 10);
    expect(y("Engine_Piston_2")).toBeCloseTo(origin[1] + L - r, 10);
    expect(y("Engine_Piston_1") - y("Engine_Piston_2")).toBeCloseTo(2 * r, 10);
  });

  it("orders the cylinders front to back along Z (cylinder 1 at the front)", () => {
    const model = build();
    const zs = ["Engine_Piston_1", "Engine_Piston_2", "Engine_Piston_3", "Engine_Piston_4"].map(
      (n) => node(model, n as Ae86DemoNodeName).position.z,
    );
    expect([...zs].sort((a, b) => b - a)).toEqual(zs);
  });

  it("keeps rods connected to crankpins and wrist pins when posed at any crank angle", () => {
    const model = build();
    const crank = node(model, "Engine_Crankshaft");
    const theta = 1.1;
    crank.rotation.z = crankSliderPose(theta, r, L).crankRotationZ;
    AE86_DEMO_ENGINE.crankPhases.forEach((phase, i) => {
      const pose = crankSliderPose(theta + phase, r, L);
      const piston = node(model, `Engine_Piston_${i + 1}` as Ae86DemoNodeName);
      const rod = node(model, `Engine_Rod_${i + 1}` as Ae86DemoNodeName);
      piston.position.y = origin[1] + pose.pinY;
      rod.position.x = origin[0] + pose.crankpin[0];
      rod.position.y = origin[1] + pose.crankpin[1];
      rod.rotation.z = pose.rodAngle;
    });
    model.root.updateWorldMatrix(true, true);
    AE86_DEMO_ENGINE.crankPhases.forEach((phase, i) => {
      const piston = node(model, `Engine_Piston_${i + 1}` as Ae86DemoNodeName);
      const rod = node(model, `Engine_Rod_${i + 1}` as Ae86DemoNodeName);
      const smallEnd = rod.localToWorld(new Vector3(0, L, 0));
      expect(smallEnd.distanceTo(piston.getWorldPosition(new Vector3()))).toBeLessThan(1e-9);
      // The crankpin built into the crankshaft geometry follows the crank rotation.
      const crankpin = crank.localToWorld(new Vector3(r * Math.sin(phase), r * Math.cos(phase), rod.position.z - crank.position.z));
      expect(crankpin.distanceTo(rod.getWorldPosition(new Vector3()))).toBeLessThan(1e-9);
    });
  });

  it("fits the whole engine under the closed hood and between the front wheels", () => {
    const model = build();
    const engineBox = new Box3();
    for (const [name, n] of model.nodes) {
      if (name.startsWith("Engine_") || name === "Exhaust_Manifold") engineBox.union(worldBox(n));
    }
    const hood = worldBox(node(model, "Body_Hood"));
    expect(engineBox.max.y).toBeLessThan(hood.min.y);
    expect(engineBox.min.z).toBeGreaterThan(hood.min.z);
    expect(engineBox.max.z).toBeLessThan(hood.max.z);
    const wheelInner = worldBox(node(model, "Wheel_Front_Left")).min.x;
    expect(engineBox.max.x).toBeLessThan(wheelInner);
    expect(engineBox.min.x).toBeGreaterThan(-wheelInner);
  });

  it("puts the intake on -X and the exhaust on +X, matching the manifest explode directions", () => {
    const model = build();
    const offset = (id: string) => manifest.components.find((c) => c.id === id)!.explodeOffset!;
    expect(Math.sign(node(model, "Engine_IntakeManifold").position.x)).toBe(Math.sign(offset("intake-manifold")[0]));
    expect(Math.sign(node(model, "Exhaust_Manifold").position.x)).toBe(Math.sign(offset("exhaust-manifold")[0]));
    expect(Math.sign(node(model, "Engine_Camshaft_Intake").position.x)).toBe(Math.sign(offset("camshaft-intake")[0]));
    expect(Math.sign(node(model, "Engine_Camshaft_Exhaust").position.x)).toBe(Math.sign(offset("camshaft-exhaust")[0]));
  });
});

describe("ae86Demo — wheels and layout", () => {
  it("places wheels on the ground with left wheels on +X and front wheels on +Z", () => {
    const model = build();
    for (const name of ["Wheel_Front_Left", "Wheel_Front_Right", "Wheel_Rear_Left", "Wheel_Rear_Right"] as const) {
      const box = worldBox(node(model, name));
      // Low-poly tyre: the lowest vertex sits on (or a few mm above) the ground.
      expect(box.min.y).toBeGreaterThanOrEqual(-1e-9);
      expect(box.min.y).toBeLessThan(0.01);
      expect(Math.sign(node(model, name).position.x)).toBe(name.endsWith("Left") ? 1 : -1);
      expect(Math.sign(node(model, name).position.z)).toBe(name.includes("Front") ? 1 : -1);
    }
  });
});

describe("ae86Demo — lifecycle", () => {
  it("builds independent instances", () => {
    const a = build();
    const b = build();
    expect(a.root).not.toBe(b.root);
    for (const geometry of a.geometries) expect(b.geometries).not.toContain(geometry);
    expect(a.materials.paint).not.toBe(b.materials.paint);
  });

  it("dispose releases every geometry and material once and detaches the root", () => {
    const model = buildAe86Demo();
    const disposed = new Map<object, number>();
    const bump = (target: object) => disposed.set(target, (disposed.get(target) ?? 0) + 1);
    model.geometries.forEach((g: BufferGeometry) => g.addEventListener("dispose", () => bump(g)));
    Object.values(model.materials).forEach((m) => m.addEventListener("dispose", () => bump(m)));
    const parent = new Mesh();
    parent.add(model.root);
    model.dispose();
    model.dispose();
    expect(disposed.size).toBe(model.geometries.length + Object.keys(model.materials).length);
    for (const times of disposed.values()) expect(times).toBe(1);
    expect(model.root.parent).toBeNull();
  });
});
