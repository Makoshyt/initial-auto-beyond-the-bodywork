/**
 * Resolves the 3D model of an IVF asset path. Only `procedural:<id>` assets known to
 * the app are built here; GLB loading (relative package paths) arrives with the asset
 * pipeline in a later task, so any other path resolves to null and the viewer shows
 * nothing instead of fetching an unknown URL (D10: no external URLs).
 */
import type { Object3D } from "three";
import { AE86_DEMO_PROCEDURAL_ID, buildAe86Demo } from "../procedural/ae86Demo";

export const PROCEDURAL_PREFIX = "procedural:";

export interface ViewerModel {
  root: Object3D;
  /** Releases GPU-side resources (idempotent). */
  dispose(): void;
}

const PROCEDURAL_BUILDERS: Readonly<Record<string, () => ViewerModel>> = {
  [AE86_DEMO_PROCEDURAL_ID]: buildAe86Demo,
};

/** Procedural id of an asset path, or null when it is not `procedural:<known id>`. */
export function proceduralIdOf(assetPath: unknown): string | null {
  if (typeof assetPath !== "string" || !assetPath.startsWith(PROCEDURAL_PREFIX)) return null;
  const id = assetPath.slice(PROCEDURAL_PREFIX.length);
  return Object.hasOwn(PROCEDURAL_BUILDERS, id) ? id : null;
}

export function isSupportedModelPath(assetPath: unknown): boolean {
  return proceduralIdOf(assetPath) !== null;
}

/** Builds a fresh model instance for the asset path, or null when unsupported. */
export function createViewerModel(assetPath: unknown): ViewerModel | null {
  const id = proceduralIdOf(assetPath);
  if (id === null) return null;
  const build = PROCEDURAL_BUILDERS[id];
  return build ? build() : null;
}
