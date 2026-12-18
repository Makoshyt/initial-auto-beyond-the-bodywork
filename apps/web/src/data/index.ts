export {
  GARAGE_SPEC_KEYS,
  compareSummaries,
  toVehicleSummary,
} from "./vehicleRepository";
export type { GarageSpecColumn, VehicleLookup, VehicleRepository, VehicleSummary } from "./vehicleRepository";
export {
  STATIC_IVF_REGISTRY,
  StaticIvfRepository,
  registryFromModules,
  resolveIvfPackage,
  staticIvfRepository,
} from "./staticIvfRepository";
export type { PackageRegistry } from "./staticIvfRepository";
export { VehicleRepositoryProvider, useVehicleRepository } from "./VehicleRepositoryContext";
