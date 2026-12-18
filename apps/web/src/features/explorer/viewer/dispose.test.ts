import {
  BoxGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  Texture,
} from "three";
import { describe, expect, it, vi } from "vitest";
import { buildAe86Demo } from "../procedural/ae86Demo";
import { collectObject3DResources, disposeObject3D, disposeResources } from "./dispose";

type DisposeEmitter = { addEventListener: (type: "dispose", listener: () => void) => void };

function countDisposals(targets: object[]) {
  const counts = new Map<object, number>();
  for (const target of targets) {
    (target as DisposeEmitter).addEventListener("dispose", () => counts.set(target, (counts.get(target) ?? 0) + 1));
  }
  return counts;
}

describe("disposeObject3D", () => {
  it("disposes shared geometries, materials and textures exactly once", () => {
    const geometry = new BoxGeometry();
    const map = new Texture();
    const normalMap = new Texture();
    const material = new MeshStandardMaterial({ map, normalMap });
    const root = new Group();
    const child = new Group();
    child.add(new Mesh(geometry, material));
    root.add(new Mesh(geometry, material), child);

    const counts = countDisposals([geometry, material, map, normalMap]);
    const report = disposeObject3D(root);

    expect(report).toEqual({ geometries: 1, materials: 1, textures: 2 });
    expect(counts.size).toBe(4);
    for (const times of counts.values()) expect(times).toBe(1);
  });

  it("handles material arrays, ShaderMaterial uniforms and texture arrays", () => {
    const uniformTexture = new Texture();
    const shader = new ShaderMaterial({ uniforms: { uMap: { value: uniformTexture }, uScale: { value: 2 } } });
    const basic = new MeshBasicMaterial();
    const arrayTexture = new Texture();
    (basic as unknown as { extraMaps: Texture[] }).extraMaps = [arrayTexture];
    const mesh = new Mesh(new SphereGeometry(), [shader, basic]);

    const spies = [shader, basic, uniformTexture, arrayTexture].map((target) => vi.spyOn(target, "dispose"));
    const report = disposeObject3D(mesh);

    expect(report).toEqual({ geometries: 1, materials: 2, textures: 2 });
    for (const spy of spies) expect(spy).toHaveBeenCalledTimes(1);
  });

  it("includes a scene's background and environment textures", () => {
    const scene = new Scene();
    const background = new Texture();
    const environment = new Texture();
    scene.background = background;
    scene.environment = environment;
    const spyBackground = vi.spyOn(background, "dispose");
    const spyEnvironment = vi.spyOn(environment, "dispose");

    expect(disposeObject3D(scene).textures).toBe(2);
    expect(spyBackground).toHaveBeenCalledTimes(1);
    expect(spyEnvironment).toHaveBeenCalledTimes(1);
  });

  it("skips subtrees owned elsewhere and can detach the children", () => {
    const kept = new Mesh(new BoxGeometry(), new MeshBasicMaterial());
    const released = new Mesh(new BoxGeometry(), new MeshBasicMaterial());
    const root = new Group();
    root.add(kept, released);
    const keptSpy = vi.spyOn(kept.geometry, "dispose");
    const releasedSpy = vi.spyOn(released.geometry, "dispose");

    disposeObject3D(root, { skip: (object) => object === kept, detachChildren: true });

    expect(keptSpy).not.toHaveBeenCalled();
    expect(releasedSpy).toHaveBeenCalledTimes(1);
    expect(root.children).toHaveLength(0);
  });

  it("is a no-op for null/undefined and for objects without resources", () => {
    expect(disposeObject3D(null)).toEqual({ geometries: 0, materials: 0, textures: 0 });
    expect(disposeObject3D(undefined)).toEqual({ geometries: 0, materials: 0, textures: 0 });
    expect(disposeObject3D(new Group())).toEqual({ geometries: 0, materials: 0, textures: 0 });
  });

  it("releases every geometry and material of the procedural demo model", () => {
    const model = buildAe86Demo();
    const used = new Set<object>();
    model.root.traverse((object) => {
      const mesh = object as Mesh;
      if (!mesh.isMesh) return;
      used.add(mesh.geometry);
      for (const material of [mesh.material].flat()) used.add(material);
    });
    const counts = countDisposals([...model.geometries, ...Object.values(model.materials)]);

    const report = disposeObject3D(model.root);

    expect(report.geometries + report.materials).toBe(used.size);
    expect(report.geometries).toBeGreaterThan(0);
    expect(counts.size).toBe(used.size);
    for (const target of used) expect(counts.get(target)).toBe(1);
    model.dispose();
  });
});

describe("collectObject3DResources / disposeResources", () => {
  it("snapshots the tree so it can be disposed after being detached", () => {
    const mesh = new Mesh(new BoxGeometry(), new MeshBasicMaterial({ map: new Texture() }));
    const root = new Group();
    root.add(mesh);
    const resources = collectObject3DResources(root);
    root.remove(mesh);
    const spy = vi.spyOn(mesh.geometry, "dispose");

    expect(disposeResources(resources)).toEqual({ geometries: 1, materials: 1, textures: 1 });
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it("collects nothing from null", () => {
    const resources = collectObject3DResources(null);
    expect(resources.geometries.size + resources.materials.size + resources.textures.size).toBe(0);
  });
});
