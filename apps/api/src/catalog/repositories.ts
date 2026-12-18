/**
 * Wiring of the repositories of every domain module. The app depends only on the
 * `Repositories` interfaces: PostgreSQL in production, in-memory in tests.
 */
import type { Queryable } from "../shared/db.js";
import {
  MemoryComponentRepository,
  PgComponentRepository,
  type ComponentRepository,
} from "../modules/components/repository.js";
import {
  MemoryManufacturerRepository,
  PgManufacturerRepository,
  type ManufacturerRepository,
} from "../modules/manufacturers/repository.js";
import {
  MemoryReferenceRepository,
  PgReferenceRepository,
  type ReferenceRepository,
} from "../modules/references/repository.js";
import { MemoryVehicleRepository, PgVehicleRepository, type VehicleRepository } from "../modules/vehicles/repository.js";
import { MemoryCatalog } from "./memoryCatalog.js";

export interface Repositories {
  manufacturers: ManufacturerRepository;
  vehicles: VehicleRepository;
  components: ComponentRepository;
  references: ReferenceRepository;
}

export function createPgRepositories(db: Queryable): Repositories {
  return {
    manufacturers: new PgManufacturerRepository(db),
    vehicles: new PgVehicleRepository(db),
    components: new PgComponentRepository(db),
    references: new PgReferenceRepository(db),
  };
}

/** Repositories over validated IVF manifests (throws InvalidPackageError for invalid ones). */
export function createMemoryRepositories(manifests: readonly unknown[]): Repositories {
  const catalog = new MemoryCatalog(manifests);
  return {
    manufacturers: new MemoryManufacturerRepository(catalog),
    vehicles: new MemoryVehicleRepository(catalog),
    components: new MemoryComponentRepository(catalog),
    references: new MemoryReferenceRepository(catalog),
  };
}
