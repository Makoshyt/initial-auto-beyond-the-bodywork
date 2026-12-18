/**
 * Consolidated explorer unit tests (E3 · testes-explorador). No browser, no WebGL,
 * no renderer: the store, the exploded-view math, capability derivation, resource
 * disposal (real Three.js objects) and the procedural geometry are exercised directly.
 */
import {
  BoxGeometry,
  CanvasTexture,
  type Material,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  type Object3D,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  Texture,
} from "three";
import { describe, expect, it, vi } from "vitest";
import manifest from "../../../../../packages/ivf-examples/ae86-demo/vehicle.ivf.json";
import { computeExplodedPosition, type Vec3 } from "./articulation";
import { type CapabilitySource, getCapabilities } from "./capabilities";
import { buildAe86Demo } from "./procedural/ae86Demo";
import { createExplorerStore, DEFAULT_EXPLORER_STATE, type ExplorerSnapshot } from "./store";
import { disposeObject3D } from "./viewer/dispose";

function snapshotOf(state: ExplorerSnapshot): ExplorerSnapshot {
  const { mode, selectedId, isolatedIds, bodyVisible, openings, explode, cameraId } = state;
  return { mode, selectedId, isolatedIds, bodyVisible, openings, explode, cameraId };
}

describe("explorer store · reset", () => {
  it("restores every field to the default state", () => {
    const store = createExplorerStore();
    const s = store.getState();
    s.setMode("engine");
    s.select("engine-block");
    s.isolate(["engine-block", "hood"]);
    s.setBodyVisible(false);
    s.setOpening("hood", 1);
    s.setOpening("door-left", 0.4);
    s.setExplode(0.8);
    s.setCamera("engine-bay");

    const dirty = snapshotOf(store.getState());
    for (const key of Object.keys(DEFAULT_EXPLORER_STATE) as (keyof ExplorerSnapshot)[]) {
      expect(dirty[key], `field ${key} should have changed`).not.toEqual(DEFAULT_EXPLORER_STATE[key]);
    }

    store.getState().reset();
    expect(snapshotOf(store.getState())).toEqual({ ...DEFAULT_EXPLORER_STATE });
  });

  it("returns to the store's own initial values and keeps actions working afterwards", () => {
    const store = createExplorerStore({ mode: "exploded", explode: 0.25 });
    store.getState().setExplode(1);
    store.getState().toggleBody();
    store.getState().reset();
    expect(store.getState().mode).toBe("exploded");
    expect(store.getState().explode).toBe(0.25);
    expect(store.getState().bodyVisible).toBe(true);

    store.getState().toggleIsolated("hood");
    expect(store.getState().isolatedIds).toEqual(["hood"]);
  });

  it("does not share arrays/objects between resets", () => {
    const store = createExplorerStore();
    store.getState().reset();
    const first = store.getState();
    store.getState().reset();
    const second = store.getState();
    expect(second.isolatedIds).not.toBe(first.isolatedIds);
    expect(second.openings).not.toBe(first.openings);
    expect(DEFAULT_EXPLORER_STATE.isolatedIds).toEqual([]);
    expect(DEFAULT_EXPLORER_STATE.openings).toEqual({});
  });
});

describe("computeExplodedPosition", () => {
  const base: Vec3 = [1.5, -0.25, 3];
  const offset: Vec3 = [0, 0.6, -1.2];

  it("returns the base position at factor 0", () => {
    expect(computeExplodedPosition(base, offset, 0)).toEqual(base);
  });

  it("returns base + offset at factor 1", () => {
    const [x, y, z] = computeExplodedPosition(base, offset, 1);
    expect(x).toBeCloseTo(1.5);
    expect(y).toBeCloseTo(0.35);
    expect(z).toBeCloseTo(1.8);
  });

  it("is reversible: going back to 0 gives the base again, and never mutates inputs", () => {
    const out = computeExplodedPosition(base, offset, 1);
    expect(computeExplodedPosition(base, offset, 0)).toEqual([1.5, -0.25, 3]);
    expect(out).not.toBe(base);
    expect(base).toEqual([1.5, -0.25, 3]);
    expect(offset).toEqual([0, 0.6, -1.2]);
  });

  it("clamps the factor to 0..1", () => {
    expect(computeExplodedPosition(base, offset, -3)).toEqual(base);
    expect(computeExplodedPosition(base, offset, 7)).toEqual(computeExplodedPosition(base, offset, 1));
    expect(computeExplodedPosition(base, offset, Number.NaN)).toEqual(base);
  });
});

describe("getCapabilities · brakes", () => {
  const example = manifest as unknown as CapabilitySource;

  it("does not expose Brakes for the example package (no brake components)", () => {
    const caps = getCapabilities(example);
    expect(caps.modes).not.toContain("brakes");
    expect(caps.supports.brakes).toBe(false);
  });

  it("does not expose Brakes when a brakes system is declared without components", () => {
    const caps = getCapabilities({
      ...example,
      systems: [...(example.systems ?? []), { id: "brakes", kind: "brakes" }],
    });
    expect(caps.modes).not.toContain("brakes");
    expect(caps.supports.brakes).toBe(false);
  });

  it("does not expose Brakes for a component pointing to an undeclared brakes system", () => {
    const caps = getCapabilities({
      ...example,
      components: [...(example.components ?? []), { id: "brake-disc-fl", system: "brakes" }],
    });
    expect(caps.modes).not.toContain("brakes");
  });

  it("exposes Brakes only once a brake component exists", () => {
    const caps = getCapabilities({
      ...example,
      systems: [...(example.systems ?? []), { id: "brakes", kind: "brakes" }],
      components: [...(example.components ?? []), { id: "brake-disc-fl", system: "brakes" }],
    });
    expect(caps.modes).toContain("brakes");
  });
});

describe("disposeObject3D · real Three.js objects", () => {
  function spyDispose<T extends { dispose: () => void }>(resource: T) {
    return vi.spyOn(resource, "dispose");
  }

  it("calls dispose on every geometry, material and texture (each once)", () => {
    const scene = new Scene();
    const background = new Texture();
    scene.background = background;

    const sharedGeometry = new BoxGeometry(1, 1, 1);
    const map = new Texture();
    const normalMap = new Texture();
    const standard = new MeshStandardMaterial({ map, normalMap });
    const a = new Mesh(sharedGeometry, standard);
    const b = new Mesh(sharedGeometry, standard);

    const sphere = new SphereGeometry(0.5, 8, 8);
    const basicA = new MeshBasicMaterial();
    const basicB = new MeshBasicMaterial({ map });
    const multi = new Mesh(sphere, [basicA, basicB]);

    const uniformTexture = new Texture();
    const shader = new ShaderMaterial({ uniforms: { tex: { value: uniformTexture } } });
    const shaderMesh = new Mesh(new BoxGeometry(2, 2, 2), shader);

    a.add(b);
    scene.add(a, multi);
    multi.add(shaderMesh);

    const geometries = [sharedGeometry, sphere, shaderMesh.geometry];
    const materials: Material[] = [standard, basicA, basicB, shader];
    const textures = [background, map, normalMap, uniformTexture];
    const spies = [...geometries, ...materials, ...textures].map(spyDispose);

    const report = disposeObject3D(scene);

    for (const spy of spies) expect(spy).toHaveBeenCalledTimes(1);
    expect(report).toEqual({ geometries: 3, materials: 4, textures: 4 });
  });

  it("is a no-op for null/undefined", () => {
    expect(disposeObject3D(null)).toEqual({ geometries: 0, materials: 0, textures: 0 });
    expect(disposeObject3D(undefined)).toEqual({ geometries: 0, materials: 0, textures: 0 });
  });

  it("releases every geometry and material of the procedural model", () => {
    const model = buildAe86Demo();
    const geometrySpies = model.geometries.map(spyDispose);
    const materialSpies = Object.values(model.materials).map(spyDispose);

    disposeObject3D(model.root);

    for (const spy of geometrySpies) expect(spy).toHaveBeenCalledTimes(1);
    // Every shared material actually used by a mesh is released.
    const used = new Set<Material>();
    model.root.traverse((o: Object3D) => {
      const m = (o as Mesh).material;
      if (Array.isArray(m)) m.forEach((x) => used.add(x));
      else if (m) used.add(m);
    });
    expect(used.size).toBeGreaterThan(0);
    Object.values(model.materials).forEach((material, i) => {
      if (used.has(material)) expect(materialSpies[i]).toHaveBeenCalledTimes(1);
    });
  });

  it("works with canvas-less textures in jsdom (no renderer involved)", () => {
    const texture = new CanvasTexture(document.createElement("canvas"));
    const mesh = new Mesh(new BoxGeometry(), new MeshBasicMaterial({ map: texture }));
    const spy = spyDispose(texture);
    disposeObject3D(mesh);
    expect(spy).toHaveBeenCalledTimes(1);
  });
});

describe("procedural AE86 demo geometry", () => {
  const nodeNames = [...new Set(manifest.components.map((c) => c.nodeName))];

  it("declares node names in the manifest", () => {
    expect(nodeNames.length).toBeGreaterThan(0);
  });

  it("contains every nodeName referenced by the manifest", () => {
    const model = buildAe86Demo();
    const names = new Set<string>();
    model.root.traverse((o: Object3D) => names.add(o.name));
    const missing = nodeNames.filter((name) => !names.has(name));
    expect(missing).toEqual([]);
    for (const name of nodeNames) {
      expect(model.nodes.get(name as never)?.name).toBe(name);
    }
    model.dispose();
  });

  it("uses unique names for every manifest node (unambiguous picking)", () => {
    const model = buildAe86Demo();
    const counts = new Map<string, number>();
    model.root.traverse((o: Object3D) => counts.set(o.name, (counts.get(o.name) ?? 0) + 1));
    for (const name of nodeNames) expect(counts.get(name)).toBe(1);
    model.dispose();
  });
});
