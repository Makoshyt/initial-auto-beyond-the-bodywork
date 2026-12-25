/**
 * Package of one vehicle for the explorer route, from the active VehicleRepository.
 *
 * Bundled packages are already in memory, so they resolve during render, without a loading
 * state. Any other repository (catalog API) goes through loading, ready and error.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { staticIvfRepository } from "../../data/staticIvfRepository";
import { useVehicleRepository } from "../../data/VehicleRepositoryContext";
import { loadVehiclePackage, prepareVehiclePackage, type VehiclePackageResult } from "./vehiclePackages";

export type VehiclePackageState =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; result: VehiclePackageResult };

export function useVehiclePackage(vehicleId: string): { state: VehiclePackageState; retry: () => void } {
  const repository = useVehicleRepository();
  const bundled = useMemo<VehiclePackageState | null>(
    () => (repository === staticIvfRepository ? { status: "ready", result: loadVehiclePackage(vehicleId) } : null),
    [repository, vehicleId],
  );
  const [remote, setRemote] = useState<VehiclePackageState>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (bundled) return;
    let active = true;
    setRemote({ status: "loading" });
    repository.getVehicle(vehicleId).then(
      (lookup) => {
        if (active) setRemote({ status: "ready", result: prepareVehiclePackage(lookup) });
      },
      () => {
        if (active) setRemote({ status: "error" });
      },
    );
    return () => {
      active = false;
    };
  }, [bundled, repository, vehicleId, attempt]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  return { state: bundled ?? remote, retry };
}
