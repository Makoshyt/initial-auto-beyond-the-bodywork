/**
 * StaticIvfRepository: VehicleRepository over the IVF packages bundled with the app.
 *
 * Packages are discovered with `import.meta.glob` in packages/ivf-examples/<id>/vehicle.ivf.json
 * (the directory name is the vehicle id). Each manifest goes through the same validator as
 * the CLI (JSON Schema + semantic checks) and must declare the id of its directory; anything
 * else is reported as invalid and never listed. Results are validated once and cached.
 *
 * This module is only imported by lazy routes, so the landing chunk never includes the manifests.
 */
import { validateManifest } from "../../../../packages/ivf/src/index.js";
import { isValidVehicleId } from "../vehicleId.js";
import {
  compareSummaries,
  toVehicleSummary,
  type VehicleLookup,
  type VehicleRepository,
  type VehicleSummary,
} from "./vehicleRepository";

/** Raw (unvalidated) manifests by vehicle id. */
export type PackageRegistry = Readonly<Record<string, unknown>>;

const MANIFEST_PATH = /\/ivf-examples\/([^/]+)\/vehicle\.ivf\.json$/;

/** Turns `import.meta.glob` results (keyed by file path) into a registry keyed by vehicle id. */
export function registryFromModules(modules: Readonly<Record<string, unknown>>): PackageRegistry {
  const registry: Record<string, unknown> = Object.create(null) as Record<string, unknown>;
  for (const path of Object.keys(modules).sort()) {
    const id = MANIFEST_PATH.exec(path)?.[1];
    // Directories that are not valid slugs are ignored (they could never be requested).
    if (id && isValidVehicleId(id)) registry[id] = modules[path];
  }
  return Object.freeze({ ...registry });
}

export const STATIC_IVF_REGISTRY: PackageRegistry = registryFromModules(
  import.meta.glob("../../../../packages/ivf-examples/*/vehicle.ivf.json", {
    eager: true,
    import: "default",
  }),
);

/**
 * Finds and validates the package of `vehicleId` (synchronous core of the repository).
 * Lookup uses own properties only, so ids such as `constructor` never hit the prototype.
 */
export function resolveIvfPackage(vehicleId: string | undefined, registry: PackageRegistry): VehicleLookup {
  const id = typeof vehicleId === "string" ? vehicleId : "";
  if (!isValidVehicleId(id) || !Object.hasOwn(registry, id)) return { status: "not-found", vehicleId: id };

  const result = validateManifest(registry[id]);
  if (!result.valid || !result.manifest) return { status: "invalid", vehicleId: id, errors: result.errors };

  if (result.manifest.id !== id) {
    return {
      status: "invalid",
      vehicleId: id,
      errors: [{ path: "/id", kind: "semantic", message: `manifest id "${result.manifest.id}" does not match "${id}"` }],
    };
  }
  return { status: "ok", vehicleId: id, manifest: result.manifest };
}

/** Receives the id and validation errors of a package that was rejected. */
export type InvalidPackageLogger = (vehicleId: string, errors: Extract<VehicleLookup, { status: "invalid" }>["errors"]) => void;

/**
 * Default logger: one console.error per rejected package (paths and messages produced by
 * the validator only; the manifest content itself is never printed).
 */
export const logInvalidPackage: InvalidPackageLogger = (vehicleId, errors) => {
  const details = errors.map((e) => `${e.path || "/"}: ${e.message}`);
  console.error(`[INITIAL AUTO] IVF package "${vehicleId}" is invalid and was ignored`, details);
};

export class StaticIvfRepository implements VehicleRepository {
  private readonly cache = new Map<string, VehicleLookup>();

  constructor(
    private readonly registry: PackageRegistry = STATIC_IVF_REGISTRY,
    private readonly onInvalid: InvalidPackageLogger = logInvalidPackage,
  ) {}

  /** Synchronous lookup, used by the explorer route which renders without a loading state. */
  resolve(vehicleId: string | undefined): VehicleLookup {
    const id = typeof vehicleId === "string" ? vehicleId : "";
    const cached = this.cache.get(id);
    if (cached) return cached;
    const lookup = resolveIvfPackage(id, this.registry);
    // Only known ids are cached, so arbitrary URLs cannot grow the cache.
    if (lookup.status !== "not-found") this.cache.set(id, lookup);
    // Reported once per package, since the result is cached.
    if (lookup.status === "invalid") this.onInvalid(id, lookup.errors);
    return lookup;
  }

  async listVehicles(): Promise<VehicleSummary[]> {
    const summaries: VehicleSummary[] = [];
    for (const id of Object.keys(this.registry)) {
      const lookup = this.resolve(id);
      if (lookup.status === "ok") summaries.push(toVehicleSummary(lookup.manifest));
    }
    return summaries.sort(compareSummaries);
  }

  async getVehicle(vehicleId: string | undefined): Promise<VehicleLookup> {
    return this.resolve(vehicleId);
  }
}

/** Default instance shared by the app. */
export const staticIvfRepository = new StaticIvfRepository();
