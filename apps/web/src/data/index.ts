export {
  GARAGE_SPEC_KEYS,
  compareSummaries,
  toVehicleSummary,
} from "./vehicleRepository";
export type { GarageSpecColumn, VehicleLookup, VehicleRepository, VehicleSummary } from "./vehicleRepository";
export {
  STATIC_IVF_REGISTRY,
  StaticIvfRepository,
  logInvalidPackage,
  registryFromModules,
  resolveIvfPackage,
  staticIvfRepository,
} from "./staticIvfRepository";
export type { InvalidPackageLogger, PackageRegistry } from "./staticIvfRepository";
export { HttpVehicleRepository, VehicleRepositoryError } from "./httpVehicleRepository";
export type { HttpVehicleRepositoryOptions, VehicleRepositoryErrorKind } from "./httpVehicleRepository";
export { createVehicleRepository, parseApiBaseUrl } from "./createVehicleRepository";
export { VehicleRepositoryProvider, useVehicleRepository } from "./VehicleRepositoryContext";
