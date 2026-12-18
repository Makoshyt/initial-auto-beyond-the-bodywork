/**
 * React access to the VehicleRepository (D11). Pages call `useVehicleRepository()`;
 * the implementation (static IVF now, HTTP in E6) is chosen by the provider.
 */
import { createContext, type ReactNode, useContext } from "react";
import { staticIvfRepository } from "./staticIvfRepository";
import type { VehicleRepository } from "./vehicleRepository";

const VehicleRepositoryContext = createContext<VehicleRepository>(staticIvfRepository);

export function VehicleRepositoryProvider({
  repository,
  children,
}: {
  repository: VehicleRepository;
  children: ReactNode;
}) {
  return <VehicleRepositoryContext.Provider value={repository}>{children}</VehicleRepositoryContext.Provider>;
}

export function useVehicleRepository(): VehicleRepository {
  return useContext(VehicleRepositoryContext);
}
