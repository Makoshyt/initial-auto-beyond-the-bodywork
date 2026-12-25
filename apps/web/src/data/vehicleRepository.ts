/**
 * Vehicle data source of the frontend (D11).
 *
 * Components depend only on this interface. StaticIvfRepository reads the IVF packages
 * bundled with the app and HttpVehicleRepository reads the catalog API; createVehicleRepository
 * chooses between them.
 *
 * Every method is asynchronous because the HTTP implementation is. A rejected promise means
 * that the source could not be read (the pages offer a retry).
 * Pure module: no React, no Three.js.
 */
import type {
  IvfLocalizedText,
  IvfManifest,
  IvfSpec,
  IvfValidationError,
  IvfVehicle,
} from "../../../../packages/ivf/src/index.js";

/**
 * Garage columns (F7). Each column lists the spec keys accepted for it, in order of
 * preference. A column with no matching spec stays empty: values are never invented.
 */
export const GARAGE_SPEC_KEYS = Object.freeze({
  engine: ["engine.code"],
  power: ["engine.power", "performance.power"],
  torque: ["engine.torque", "performance.torque"],
  weight: ["mass.curb", "weight.curb", "body.curbWeight"],
  drivetrain: ["drivetrain.layout"],
} as const);

export type GarageSpecColumn = keyof typeof GARAGE_SPEC_KEYS;

/** Light view of a vehicle for listings (garage). */
export interface VehicleSummary {
  id: string;
  name?: IvfLocalizedText;
  vehicle: IvfVehicle;
  /** True when any 3D asset of the package is flagged as demonstrative. */
  demonstration: boolean;
  /** Garage specs, kept with unit, source and status; absent when not declared. */
  keySpecs: Partial<Record<GarageSpecColumn, IvfSpec>>;
}

export type VehicleLookup =
  | { status: "ok"; vehicleId: string; manifest: IvfManifest }
  | { status: "not-found"; vehicleId: string }
  | { status: "invalid"; vehicleId: string; errors: IvfValidationError[] };

export interface VehicleRepository {
  /** Valid vehicles only, sorted by manufacturer, model and id. Invalid packages are left out. */
  listVehicles(): Promise<VehicleSummary[]>;
  /** Full validated manifest of one vehicle, or why it is unavailable. */
  getVehicle(vehicleId: string | undefined): Promise<VehicleLookup>;
}

/** Builds the listing view of a validated manifest. */
export function toVehicleSummary(manifest: IvfManifest): VehicleSummary {
  const keySpecs: Partial<Record<GarageSpecColumn, IvfSpec>> = {};
  for (const column of Object.keys(GARAGE_SPEC_KEYS) as GarageSpecColumn[]) {
    for (const key of GARAGE_SPEC_KEYS[column]) {
      const spec = manifest.specs.find((s) => s.key === key);
      if (spec) {
        keySpecs[column] = spec;
        break;
      }
    }
  }
  return {
    id: manifest.id,
    ...(manifest.name ? { name: manifest.name } : {}),
    vehicle: manifest.vehicle,
    demonstration: manifest.assets.some((a) => a.demonstration === true),
    keySpecs,
  };
}

/** Stable order for listings. */
export function compareSummaries(a: VehicleSummary, b: VehicleSummary): number {
  return (
    a.vehicle.manufacturer.localeCompare(b.vehicle.manufacturer, "en") ||
    a.vehicle.model.localeCompare(b.vehicle.model, "en") ||
    (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
  );
}
