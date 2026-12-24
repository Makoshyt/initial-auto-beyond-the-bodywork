/**
 * Canonical form of a validated manifest: the one stored in the catalog and served by
 * GET /vehicles/:slug/ivf. It has the same meaning as the source, but writes in a single way
 * what IVF allows to be written in two:
 *
 * - empty optional lists are omitted;
 * - `demonstration: false` is omitted (it is the default);
 * - a relation without status is explicitly "unverified" (project premise).
 */
import type { IvfAsset, IvfComponent, IvfManifest } from "../../../../packages/ivf/src/index.js";

function canonicalComponent(component: IvfComponent): IvfComponent {
  const { sourceRefs, relations, failureSymptoms, interactions, ...rest } = component;
  return {
    ...rest,
    ...(sourceRefs?.length ? { sourceRefs } : {}),
    ...(relations?.length ? { relations: relations.map((r) => ({ ...r, status: r.status ?? "unverified" })) } : {}),
    ...(failureSymptoms?.length ? { failureSymptoms } : {}),
    ...(interactions?.length ? { interactions } : {}),
  };
}

function canonicalAsset(asset: IvfAsset): IvfAsset {
  const { demonstration, ...rest } = asset;
  return demonstration ? { ...rest, demonstration } : rest;
}

export function canonicalManifest(manifest: IvfManifest): IvfManifest {
  const { cameras, animations, ...rest } = manifest;
  return {
    ...rest,
    components: manifest.components.map(canonicalComponent),
    assets: manifest.assets.map(canonicalAsset),
    ...(cameras?.length ? { cameras } : {}),
    ...(animations?.length ? { animations } : {}),
  };
}
