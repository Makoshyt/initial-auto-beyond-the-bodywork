/**
 * Releases the GPU-side resources of a Three.js object tree (F13): every geometry,
 * material and texture reachable from the root is disposed exactly once, even when
 * shared between meshes. Pure Three.js (no renderer needed), so it runs in jsdom.
 *
 * Textures are found in material properties (`map`, `normalMap`, `envMap`…, arrays of
 * textures) and in ShaderMaterial uniforms; a Scene's `background` and `environment`
 * are included when they are textures.
 */
import type { BufferGeometry, Material, Object3D, Texture } from "three";

export interface DisposeOptions {
  /** Subtrees for which this returns true are skipped entirely (owned elsewhere). */
  skip?: ((object: Object3D) => boolean) | undefined;
  /** Removes the children from the root after disposing (default false). */
  detachChildren?: boolean | undefined;
}

export interface DisposeReport {
  geometries: number;
  materials: number;
  textures: number;
}

function isTexture(value: unknown): value is Texture {
  return typeof value === "object" && value !== null && (value as { isTexture?: unknown }).isTexture === true;
}

function isMaterial(value: unknown): value is Material {
  return typeof value === "object" && value !== null && (value as { isMaterial?: unknown }).isMaterial === true;
}

function isGeometry(value: unknown): value is BufferGeometry {
  return (
    typeof value === "object" && value !== null && (value as { isBufferGeometry?: unknown }).isBufferGeometry === true
  );
}

function collectTextures(value: unknown, into: Set<Texture>): void {
  if (isTexture(value)) into.add(value);
  else if (Array.isArray(value)) for (const item of value) if (isTexture(item)) into.add(item);
}

function texturesOfMaterial(material: Material, into: Set<Texture>): void {
  for (const value of Object.values(material)) collectTextures(value, into);
  const uniforms = (material as { uniforms?: Record<string, { value?: unknown } | undefined> }).uniforms;
  if (uniforms && typeof uniforms === "object") {
    for (const uniform of Object.values(uniforms)) collectTextures(uniform?.value, into);
  }
}

function materialsOf(object: Object3D): Material[] {
  const material = (object as { material?: unknown }).material;
  if (Array.isArray(material)) return material.filter(isMaterial);
  return isMaterial(material) ? [material] : [];
}

/** GPU-side resources reachable from an object tree (each listed once). */
export interface Object3DResources {
  geometries: ReadonlySet<BufferGeometry>;
  materials: ReadonlySet<Material>;
  textures: ReadonlySet<Texture>;
}

/**
 * Collects (without disposing) every geometry, material and texture under `root`.
 * Lets a caller snapshot the tree while it is still attached and dispose later.
 */
export function collectObject3DResources(
  root: Object3D | null | undefined,
  options: Pick<DisposeOptions, "skip"> = {},
): Object3DResources {
  const geometries = new Set<BufferGeometry>();
  const materials = new Set<Material>();
  const textures = new Set<Texture>();
  if (!root) return { geometries, materials, textures };

  const visit = (object: Object3D) => {
    if (options.skip?.(object)) return;
    const geometry = (object as { geometry?: unknown }).geometry;
    if (isGeometry(geometry)) geometries.add(geometry);
    for (const material of materialsOf(object)) materials.add(material);
    const scene = object as { isScene?: boolean; background?: unknown; environment?: unknown };
    if (scene.isScene === true) {
      collectTextures(scene.background, textures);
      collectTextures(scene.environment, textures);
    }
    for (const child of object.children) visit(child);
  };
  visit(root);

  for (const material of materials) texturesOfMaterial(material, textures);
  return { geometries, materials, textures };
}

/** Disposes collected resources and reports how many of each were released. */
export function disposeResources(resources: Object3DResources): DisposeReport {
  for (const geometry of resources.geometries) geometry.dispose();
  for (const material of resources.materials) material.dispose();
  for (const texture of resources.textures) texture.dispose();
  return {
    geometries: resources.geometries.size,
    materials: resources.materials.size,
    textures: resources.textures.size,
  };
}

/**
 * Disposes every geometry, material and texture under `root` (each once) and returns
 * how many of each were released. Safe to call with null/undefined (no-op).
 */
export function disposeObject3D(root: Object3D | null | undefined, options: DisposeOptions = {}): DisposeReport {
  if (!root) return { geometries: 0, materials: 0, textures: 0 };
  const report = disposeResources(collectObject3DResources(root, options));
  if (options.detachChildren) {
    for (const child of [...root.children]) root.remove(child);
  }
  return report;
}
