/**
 * Loads the IVF package of a vehicle for the explorer route (F1/F2).
 *
 * Packages come from a VehicleRepository (D11): the bundled ones synchronously through
 * loadVehiclePackage, the catalog API ones through useVehiclePackage. Both validate each
 * manifest with the same validator as the CLI (JSON Schema + semantic checks), so a broken or
 * hostile package never reaches the scene. This module only adds what the explorer needs
 * (asset, capabilities).
 *
 * Pure module: no React, no Three.js.
 */
import type { IvfManifest, IvfValidationError } from "../../../../../packages/ivf/src/index.js";
import { type PackageRegistry, resolveIvfPackage, STATIC_IVF_REGISTRY } from "../../data/staticIvfRepository";
import type { VehicleLookup } from "../../data/vehicleRepository";
import { type ExplorerCapabilities, getCapabilities } from "./capabilities";

export type { PackageRegistry };

export const STATIC_PACKAGES: PackageRegistry = STATIC_IVF_REGISTRY;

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
 * Finds, validates and prepares the bundled package of `vehicleId`.
 * Lookup uses own properties only, so ids such as `constructor` never hit the prototype.
 */
export function loadVehiclePackage(
  vehicleId: string | undefined,
  registry: PackageRegistry = STATIC_PACKAGES,
): VehiclePackageResult {
  return prepareVehiclePackage(resolveIvfPackage(vehicleId, registry));
}

/** Adds what the explorer needs to a package already validated by any VehicleRepository. */
export function prepareVehiclePackage(lookup: VehicleLookup): VehiclePackageResult {
  if (lookup.status !== "ok") return lookup;

  const id = lookup.vehicleId;
  const manifest = lookup.manifest;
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
