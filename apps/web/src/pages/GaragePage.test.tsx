/**
 * /garage (F7): editorial numbered index of the vehicles with a valid IVF package,
 * plus loading, empty and error states and accessibility (axe-core).
 */
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { createMemoryRouter, MemoryRouter, RouterProvider } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import manifest from "../../../../packages/ivf-examples/ae86-demo/vehicle.ivf.json";
import { StaticIvfRepository } from "../data/staticIvfRepository";
import { toVehicleSummary, type VehicleRepository, type VehicleSummary } from "../data/vehicleRepository";
import { VehicleRepositoryProvider } from "../data/VehicleRepositoryContext";
import type { IvfManifest } from "../../../../packages/ivf/src/index.js";
import { i18n } from "../i18n/index.js";
import { routes } from "../routes.js";
import GaragePage from "./GaragePage";

const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

function renderGarage(repository?: VehicleRepository) {
  const page = (
    <MemoryRouter initialEntries={["/garage"]}>
      <GaragePage />
    </MemoryRouter>
  );
  return render(repository ? <VehicleRepositoryProvider repository={repository}>{page}</VehicleRepositoryProvider> : page);
}

async function seriousViolations() {
  const results = await axe.run(document.body, {
    resultTypes: ["violations"],
    rules: { "color-contrast": { enabled: false } },
  });
  return results.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => v.id);
}

afterEach(async () => {
  await i18n.changeLanguage("en");
});

describe("GaragePage", () => {
  it("lists the AE86 demonstration as a numbered index with name, manufacturer, generation, engine and years", async () => {
    renderGarage();
    const list = await screen.findByRole("list", { name: "Available vehicles" });
    const items = within(list).getAllByRole("listitem");
    expect(items).toHaveLength(1);

    const item = items[0]!;
    expect(item).toHaveAttribute("data-vehicle-id", "ae86-demo");
    expect(item).toHaveTextContent("01");
    const link = within(item).getByRole("link", { name: "Toyota AE86 Sprinter Trueno 4A-GE (demonstration)" });
    expect(link).toHaveAttribute("href", "/garage/ae86-demo");
    expect(within(item).getByRole("heading", { level: 2 })).toContainElement(link);

    const value = (term: string) => within(item).getByText(term).nextElementSibling;
    expect(value("Manufacturer")).toHaveTextContent("Toyota");
    expect(value("Generation")).toHaveTextContent("AE86");
    expect(value("Engine")).toHaveTextContent("4A-GE");
    expect(value("Engine")).toHaveTextContent("Not verified");
    expect(value("Years")).toHaveTextContent("1983–1987");
    expect(item).toHaveTextContent("Demonstration geometry — not an exact replica");
    expect(screen.getByText("1 vehicle available")).toBeInTheDocument();
  });

  it("does not announce future vehicles of the roadmap", async () => {
    renderGarage();
    await screen.findByRole("list", { name: "Available vehicles" });
    for (const future of ["RX-7", "Skyline", "Supra", "NSX", "Lancer", "Impreza", "Silvia"]) {
      expect(document.body).not.toHaveTextContent(future);
    }
  });

  it("leaves out invalid packages", async () => {
    const broken = clone(manifest) as Record<string, unknown>;
    broken.id = "broken-demo";
    delete broken.vehicle;
    const repository = new StaticIvfRepository({ "ae86-demo": manifest, "broken-demo": broken });
    renderGarage(repository);
    const list = await screen.findByRole("list", { name: "Available vehicles" });
    expect(within(list).getAllByRole("listitem").map((li) => li.getAttribute("data-vehicle-id"))).toEqual(["ae86-demo"]);
    expect(document.body).not.toHaveTextContent("broken-demo");
  });

  it("shows a loading status while the repository answers", async () => {
    let resolve: (value: VehicleSummary[]) => void = () => {};
    const repository: VehicleRepository = {
      listVehicles: () => new Promise((r) => (resolve = r)),
      getVehicle: async (id) => ({ status: "not-found", vehicleId: id ?? "" }),
    };
    renderGarage(repository);
    expect(screen.getByRole("status")).toHaveTextContent("Loading the collection…");
    resolve([]);
    expect(await screen.findByRole("heading", { level: 2, name: "The garage is empty" })).toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("handles the empty state without a list", async () => {
    renderGarage({
      listVehicles: async () => [],
      getVehicle: async (id) => ({ status: "not-found", vehicleId: id ?? "" }),
    });
    expect(await screen.findByRole("heading", { level: 2, name: "The garage is empty" })).toBeInTheDocument();
    expect(screen.queryByRole("list")).not.toBeInTheDocument();
    expect(await seriousViolations()).toEqual([]);
  });

  it("handles the error state and retries", async () => {
    const user = userEvent.setup();
    const listVehicles = vi
      .fn<VehicleRepository["listVehicles"]>()
      .mockRejectedValueOnce(new Error("network down"))
      .mockResolvedValue([toVehicleSummary(manifest as unknown as IvfManifest)]);
    renderGarage({ listVehicles, getVehicle: async (id) => ({ status: "not-found", vehicleId: id ?? "" }) });

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("The collection could not be loaded");
    expect(alert).not.toHaveTextContent("network down");
    expect(await seriousViolations()).toEqual([]);

    await user.click(within(alert).getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("list", { name: "Available vehicles" })).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(listVehicles).toHaveBeenCalledTimes(2);
  });

  it("shows 'not declared' instead of inventing a missing engine value", async () => {
    const summary = toVehicleSummary(manifest as unknown as IvfManifest);
    const withoutEngine: VehicleSummary = { ...summary, keySpecs: {}, vehicle: { ...summary.vehicle, years: { start: 1983 } } };
    renderGarage({
      listVehicles: async () => [withoutEngine],
      getVehicle: async (id) => ({ status: "not-found", vehicleId: id ?? "" }),
    });
    const item = (await screen.findAllByRole("listitem"))[0]!;
    expect(within(item).getByText("Engine").nextElementSibling).toHaveTextContent("Not declared");
    expect(within(item).getByText("Years").nextElementSibling).toHaveTextContent("1983–present");
  });

  it("is translated to pt-BR", async () => {
    await i18n.changeLanguage("pt-BR");
    renderGarage();
    const list = await screen.findByRole("list", { name: "Veículos disponíveis" });
    const item = within(list).getAllByRole("listitem")[0]!;
    expect(within(item).getByRole("link", { name: "Toyota AE86 Sprinter Trueno 4A-GE (demonstração)" })).toBeInTheDocument();
    expect(within(item).getByText("Fabricante")).toBeInTheDocument();
    expect(within(item).getByText("Motor").nextElementSibling).toHaveTextContent("Não verificado");
    expect(screen.getByText("1 veículo disponível")).toBeInTheDocument();
  });

  it.each(["en", "pt-BR"])("the /garage route (%s) has no serious or critical axe violations", async (language) => {
    await i18n.changeLanguage(language);
    const router = createMemoryRouter(routes, { initialEntries: ["/garage"] });
    render(<RouterProvider router={router} />);
    await screen.findByRole("list", { name: language === "en" ? "Available vehicles" : "Veículos disponíveis" });
    expect(await seriousViolations()).toEqual([]);
  });

  it("navigates from the index to the technical sheet", async () => {
    const user = userEvent.setup();
    const router = createMemoryRouter(routes, { initialEntries: ["/garage"] });
    render(<RouterProvider router={router} />);
    await user.click(await screen.findByRole("link", { name: "Toyota AE86 Sprinter Trueno 4A-GE (demonstration)" }));
    expect(router.state.location.pathname).toBe("/garage/ae86-demo");
  });
});
