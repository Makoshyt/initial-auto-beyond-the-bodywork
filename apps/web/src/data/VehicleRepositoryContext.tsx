/**
 * React access to the VehicleRepository (D11). Pages call `useVehicleRepository()`.
 * The default instance is chosen once per session by `VITE_API_URL` (catalog API or
 * bundled IVF packages); the provider replaces it, for example in tests.
 */
import { createContext, type ReactNode, useContext } from "react";
import { createVehicleRepository } from "./createVehicleRepository";
import type { VehicleRepository } from "./vehicleRepository";

const VehicleRepositoryContext = createContext<VehicleRepository>(
  createVehicleRepository(import.meta.env.VITE_API_URL as string | undefined),
);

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
