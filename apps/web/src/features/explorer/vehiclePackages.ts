/**
 * Loads the IVF package of a vehicle for the explorer route (F1/F2).
 *
 * At this stage the packages are bundled statically (the example manifest is a JSON
 * import that only lives in the /explore chunk). Every manifest goes through the same
 * validator as the CLI (JSON Schema + semantic checks) before the explorer uses it, so
 * a broken or hostile package never reaches the scene. A data repository (static/HTTP,
 * D11) will replace the registry in a later task without changing the result shape.
 *
 * Pure module: no React, no Three.js.
 */
import ae86Demo from "../../../../../packages/ivf-examples/ae86-demo/vehicle.ivf.json";
import {
  type IvfManifest,
  type IvfValidationError,
  validateManifest,
} from "../../../../../packages/ivf/src/index.js";
import { isValidVehicleId } from "../../vehicleId.js";
import { type ExplorerCapabilities, getCapabilities } from "./capabilities";

/** Raw (unvalidated) manifests by vehicle id. */
export type PackageRegistry = Readonly<Record<string, unknown>>;

export const STATIC_PACKAGES: PackageRegistry = Object.freeze({
  "ae86-demo": ae86Demo as unknown,
});

/** Maximum validation errors shown to the user (the rest is summarized). */
export const MAX_DISPLAYED_ERRORS = 5;

export type VehiclePackageResult =
  | { status: "not-found"; vehicleId: string }
  | { status: "invalid"; vehicleId: string; errors: IvfValidationError[] }
  | {
      status: "ok";
      vehicleId: string;
      manifest: IvfManifest;
      capabilities: ExplorerCapabilities;
      /** Asset path given to the viewer (first declared asset). */
      assetPath: string;
      /** Whether the package flags its geometry as demonstrative. */
      demonstration: boolean;
    };

/**
 * Finds, validates and prepares the package of `vehicleId`.
 * Lookup uses own properties only, so ids such as `constructor` never hit the prototype.
 */
export function loadVehiclePackage(
  vehicleId: string | undefined,
  registry: PackageRegistry = STATIC_PACKAGES,
): VehiclePackageResult {
  const id = typeof vehicleId === "string" ? vehicleId : "";
  if (!isValidVehicleId(id) || !Object.hasOwn(registry, id)) return { status: "not-found", vehicleId: id };

  const result = validateManifest(registry[id]);
  if (!result.valid || !result.manifest) return { status: "invalid", vehicleId: id, errors: result.errors };

  const manifest = result.manifest;
  if (manifest.id !== id) {
    return {
      status: "invalid",
      vehicleId: id,
      errors: [{ path: "/id", kind: "semantic", message: `manifest id "${manifest.id}" does not match "${id}"` }],
    };
  }
  const asset = manifest.assets[0];
  if (!asset) {
    return {
      status: "invalid",
      vehicleId: id,
      errors: [{ path: "/assets", kind: "semantic", message: "package declares no 3D asset" }],
    };
  }

  return {
    status: "ok",
    vehicleId: id,
    manifest,
    capabilities: getCapabilities(manifest),
    assetPath: asset.path,
    demonstration: manifest.assets.some((a) => a.demonstration === true),
  };
}
