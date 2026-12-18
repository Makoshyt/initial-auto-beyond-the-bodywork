import { render, screen } from "@testing-library/react";
import { useEffect, useState } from "react";
import { describe, expect, it } from "vitest";
import { staticIvfRepository } from "./staticIvfRepository";
import type { VehicleRepository } from "./vehicleRepository";
import { useVehicleRepository, VehicleRepositoryProvider } from "./VehicleRepositoryContext";

function VehicleIds() {
  const repo = useVehicleRepository();
  const [ids, setIds] = useState<string[] | null>(null);
  useEffect(() => {
    void repo.listVehicles().then((list) => setIds(list.map((v) => v.id)));
  }, [repo]);
  return <p>{ids === null ? "loading" : ids.join(",") || "empty"}</p>;
}

describe("VehicleRepository context", () => {
  it("defaults to the static IVF repository", async () => {
    render(<VehicleIds />);
    expect(await screen.findByText("ae86-demo")).toBeInTheDocument();
  });

  it("lets the implementation be swapped without changing components", async () => {
    const fake: VehicleRepository = {
      listVehicles: async () => [],
      getVehicle: async (id) => ({ status: "not-found", vehicleId: id ?? "" }),
    };
    render(
      <VehicleRepositoryProvider repository={fake}>
        <VehicleIds />
      </VehicleRepositoryProvider>,
    );
    expect(await screen.findByText("empty")).toBeInTheDocument();
    expect(fake).not.toBe(staticIvfRepository);
  });
});
