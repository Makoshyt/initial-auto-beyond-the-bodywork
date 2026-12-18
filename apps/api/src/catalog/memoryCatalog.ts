/**
 * In-memory catalog built from validated IVF manifests.
 *
 * It backs the in-memory repositories of every module: used by the tests (no database,
 * no network) and as a reference implementation of the repository contracts. Manifests
 * are re-validated here, so an invalid package can never be served by the API.
 */
import { validateManifest, type IvfManifest } from "../../../../packages/ivf/src/index.js";
import { compareKeys } from "../shared/pagination.js";
import { slugify } from "../shared/slug.js";

export class InvalidPackageError extends Error {
  constructor(
    readonly packageId: string,
    readonly details: string[],
  ) {
    super(`IVF package "${packageId}" is invalid: ${details.slice(0, 5).join("; ")}`);
    this.name = "InvalidPackageError";
  }
}

export interface CatalogManufacturer {
  slug: string;
  name: string;
}

export class MemoryCatalog {
  /** Validated manifests sorted by id (the vehicle slug). */
  readonly vehicles: readonly IvfManifest[];
  /** Manufacturers derived from the manifests, sorted by slug. */
  readonly manufacturers: readonly CatalogManufacturer[];

  constructor(manifests: readonly unknown[]) {
    const vehicles: IvfManifest[] = [];
    for (const [index, raw] of manifests.entries()) {
      const result = validateManifest(raw);
      if (!result.valid || !result.manifest) {
        const id = typeof (raw as { id?: unknown })?.id === "string" ? (raw as { id: string }).id : `#${index}`;
        throw new InvalidPackageError(
          id,
          result.errors.map((e) => `${e.path || "/"}: ${e.message}`),
        );
      }
      if (vehicles.some((v) => v.id === result.manifest!.id)) {
        throw new InvalidPackageError(result.manifest.id, ["duplicate vehicle id"]);
      }
      vehicles.push(structuredClone(result.manifest));
    }
    this.vehicles = Object.freeze(vehicles.sort((a, b) => compareKeys(a.id, b.id)));

    const bySlug = new Map<string, CatalogManufacturer>();
    for (const v of this.vehicles) {
      const slug = manufacturerSlug(v);
      if (!bySlug.has(slug)) bySlug.set(slug, { slug, name: v.vehicle.manufacturer });
    }
    this.manufacturers = Object.freeze([...bySlug.values()].sort((a, b) => compareKeys(a.slug, b.slug)));
  }

  findVehicle(slug: string): IvfManifest | undefined {
    return this.vehicles.find((v) => v.id === slug);
  }
}

export function manufacturerSlug(manifest: IvfManifest): string {
  return slugify(manifest.vehicle.manufacturer);
}
