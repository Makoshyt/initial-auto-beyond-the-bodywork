/**
 * /garage/:vehicleId (F8): verifiable technical sheet — history, specs with unit, source
 * and status (with accessible tooltip), numbered references, credits/licenses, CTA to the
 * explorer, loading/not-found/invalid/error states, i18n and accessibility (axe-core).
 */
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import manifestJson from "../../../../packages/ivf-examples/ae86-demo/vehicle.ivf.json";
import type { IvfManifest } from "../../../../packages/ivf/src/index.js";
import { StaticIvfRepository } from "../data/staticIvfRepository";
import type { VehicleLookup, VehicleRepository } from "../data/vehicleRepository";
import { VehicleRepositoryProvider } from "../data/VehicleRepositoryContext";
import { i18n } from "../i18n/index.js";
import { routes } from "../routes.js";
import VehiclePage from "./VehiclePage";

const manifest = manifestJson as unknown as IvfManifest;
const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const NAME = "Toyota AE86 Sprinter Trueno 4A-GE (demonstration)";
const SPEC_HINT = "Not verified: this value has not yet been checked by a person against the cited source, so it may be inaccurate.";

function renderVehicle(path = "/garage/ae86-demo", repository?: VehicleRepository) {
  const router = createMemoryRouter(
    [
      { path: "/garage/:vehicleId", element: <VehiclePage /> },
      { path: "/garage", element: <p>garage</p> },
      { path: "/explore/:vehicleId", element: <p>explorer</p> },
    ],
    { initialEntries: [path] },
  );
  const tree = <RouterProvider router={router} />;
  render(repository ? <VehicleRepositoryProvider repository={repository}>{tree}</VehicleRepositoryProvider> : tree);
  return router;
}

function repositoryWith(lookup: (id: string) => VehicleLookup | Promise<VehicleLookup>): VehicleRepository {
  return {
    listVehicles: async () => [],
    getVehicle: async (id) => lookup(id ?? ""),
  };
}

async function seriousViolations() {
  const results = await axe.run(document.body, {
    resultTypes: ["violations"],
    rules: { "color-contrast": { enabled: false } },
  });
  return results.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => v.id);
}

/** The dd that follows a dt with the given text inside `scope`. */
const valueOf = (scope: HTMLElement, term: string) => within(scope).getByText(term, { selector: "dt" }).nextElementSibling as HTMLElement;

afterEach(async () => {
  await i18n.changeLanguage("en");
});

describe("VehiclePage", () => {
  it("shows the vehicle identity, the demonstration notice and the CTA to the explorer", async () => {
    const user = userEvent.setup();
    const router = renderVehicle();
    const heading = await screen.findByRole("heading", { level: 1, name: NAME });
    const article = screen.getByRole("article");
    expect(article).toContainElement(heading);
    expect(screen.getByTestId("vehicle-demo-notice")).toHaveTextContent("Demonstration geometry — not an exact replica");

    expect(valueOf(article, "Manufacturer")).toHaveTextContent("Toyota");
    expect(valueOf(article, "Model")).toHaveTextContent("Sprinter Trueno");
    expect(valueOf(article, "Generation")).toHaveTextContent("AE86");
    expect(valueOf(article, "Version")).toHaveTextContent("4A-GE (demonstration)");
    expect(valueOf(article, "Years")).toHaveTextContent("1983–1987");

    const cta = screen.getByRole("link", { name: "Explore in 3D" });
    expect(cta).toHaveAttribute("href", "/explore/ae86-demo");
    await user.click(cta);
    expect(router.state.location.pathname).toBe("/explore/ae86-demo");
  });

  it("shows a short history flagged as not verified and pointing to the references", async () => {
    renderVehicle();
    const history = await screen.findByRole("region", { name: "History" });
    expect(history).toHaveTextContent(/Compact rear-wheel-drive coupé of the 1980s/);
    const badge = within(history).getByRole("button", { name: "Not verified" });
    expect(badge).toHaveAccessibleDescription(
      "Not verified: this text has not yet been reviewed by a person against the references of the package.",
    );
    const link = within(history).getByRole("link", { name: "Pending review against the 3 references listed below" });
    expect(link).toHaveAttribute("href", "#vehicle-references");
    expect(document.getElementById("vehicle-references")).toHaveTextContent("References");
  });

  it("lists every spec with value, unit, numbered source and status", async () => {
    renderVehicle();
    const specs = await screen.findByRole("region", { name: "Specifications" });
    const terms = within(specs).getAllByRole("term");
    expect(terms).toHaveLength(manifest.specs.length);
    for (const term of terms) {
      const value = term.nextElementSibling as HTMLElement;
      expect(value, term.textContent ?? "").toHaveTextContent(/Source: \[\d\] /);
      expect(within(value).getByRole("button", { name: "Not verified" })).toHaveAccessibleDescription(SPEC_HINT);
    }

    const displacement = valueOf(specs, "Displacement");
    expect(displacement).toHaveTextContent("1,587 cm³");
    expect(displacement).toHaveTextContent("Source: [1] 4A-GE engine repair manual");
    expect(valueOf(specs, "Bore")).toHaveTextContent("81 mm");
    expect(valueOf(specs, "Drive layout")).toHaveTextContent("Front engine, rear-wheel drive");
    expect(valueOf(specs, "Drive layout")).toHaveTextContent("Source: [2] Corolla Levin / Sprinter Trueno (AE86)");
    // Dimensionless values are shown without a unit.
    expect(valueOf(specs, "Engine code")).toHaveTextContent(/^4A-GE ?Not verified/);
  });

  it("opens the status tooltip on hover and focus and closes it with Escape", async () => {
    const user = userEvent.setup();
    renderVehicle();
    const specs = await screen.findByRole("region", { name: "Specifications" });
    const button = within(valueOf(specs, "Displacement")).getByRole("button", { name: "Not verified" });
    const tooltipId = button.getAttribute("aria-describedby")!;
    const tooltip = document.getElementById(tooltipId)!;
    expect(tooltip).toHaveAttribute("role", "tooltip");
    expect(tooltip).toHaveTextContent(SPEC_HINT);
    expect(tooltip).toHaveAttribute("data-state", "closed");

    await user.hover(button);
    expect(tooltip).toHaveAttribute("data-state", "open");
    await user.unhover(button);
    expect(tooltip).toHaveAttribute("data-state", "closed");

    act(() => button.focus());
    expect(tooltip).toHaveAttribute("data-state", "open");
    await user.keyboard("{Escape}");
    expect(tooltip).toHaveAttribute("data-state", "closed");
    expect(button).toHaveFocus();

    await user.click(button);
    expect(tooltip).toHaveAttribute("data-state", "open");
    expect(await seriousViolations()).toEqual([]);
  });

  it("numbers the references and shows credits and licenses of the assets", async () => {
    renderVehicle();
    const list = await screen.findByRole("list", { name: "Numbered references" });
    const items = within(list).getAllByRole("listitem");
    expect(items).toHaveLength(3);
    expect(items.map((item) => item.id)).toEqual([
      "ref-toyota-4age-repair-manual",
      "ref-toyota-ae86-new-car-features",
      "ref-heywood-ice-fundamentals",
    ]);
    expect(items[0]).toHaveTextContent("[1]");
    expect(items[0]).toHaveTextContent("Reference 1:");
    expect(items[2]).toHaveTextContent("John B. Heywood. Internal Combustion Engine Fundamentals. McGraw-Hill, 1988.");

    const credits = screen.getByRole("list", { name: "Assets and licenses" });
    const asset = within(credits).getAllByRole("listitem")[0]!;
    expect(asset).toHaveAttribute("data-asset-id", "ae86-demo-geometry");
    expect(asset).toHaveTextContent("Demonstration geometry — not an exact replica");
    expect(valueOf(asset, "License")).toHaveTextContent("MIT");
    expect(valueOf(asset, "Holder")).toHaveTextContent("INITIAL AUTO contributors");
    expect(valueOf(asset, "Attribution")).toHaveTextContent(/not affiliated with or endorsed by them/);
    expect(valueOf(asset, "Asset")).toHaveTextContent("procedural:ae86-demo");
  });

  it("shows a verified value only with a cited source and renders safe source links", async () => {
    const m = clone(manifest);
    m.references[0]!.url = "https://example.org/manual";
    m.references[1]!.url = "javascript:alert(1)";
    m.specs = [
      { key: "engine.bore", label: { en: "Bore" }, value: 81, unit: "mm", sourceRef: m.references[0]!.id, status: "verified" },
      { key: "engine.stroke", label: { en: "Stroke" }, value: 77, unit: "mm", status: "verified" },
      { key: "drivetrain.layout", label: { en: "Drive layout" }, value: "FR", unit: "", sourceRef: m.references[1]!.id, status: "unverified" },
    ];
    renderVehicle("/garage/ae86-demo", repositoryWith((id) => ({ status: "ok", vehicleId: id, manifest: m })));
    const specs = await screen.findByRole("region", { name: "Specifications" });

    const bore = valueOf(specs, "Bore");
    expect(within(bore).getByText("Verified")).toHaveAttribute("data-status", "verified");
    expect(within(bore).queryByRole("button")).not.toBeInTheDocument();
    expect(within(bore).getByRole("link", { name: /^\[1\] / })).toHaveAttribute("href", "https://example.org/manual");

    const stroke = valueOf(specs, "Stroke");
    expect(stroke).toHaveTextContent("No source cited");
    expect(within(stroke).getByRole("button", { name: "Not verified" })).toHaveAccessibleDescription(
      "Not verified: no source is cited for this value, so it cannot be verified yet.",
    );

    const drive = valueOf(specs, "Drive layout");
    expect(within(drive).queryByRole("link")).not.toBeInTheDocument();
    const refs = screen.getByRole("list", { name: "Numbered references" });
    expect(within(refs).getAllByRole("link")).toHaveLength(1);
    expect(document.querySelector('a[href^="javascript"]')).toBeNull();
  });

  it("shows the empty states without inventing content", async () => {
    const m = clone(manifest);
    delete m.history;
    m.specs = [];
    m.references = [];
    renderVehicle("/garage/ae86-demo", repositoryWith((id) => ({ status: "ok", vehicleId: id, manifest: m })));
    expect(await screen.findByText("The package does not include a history.")).toBeInTheDocument();
    expect(screen.getByText("The package declares no specifications.")).toBeInTheDocument();
    expect(screen.getByText("The package cites no references.")).toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Numbered references" })).not.toBeInTheDocument();
  });

  it("shows a loading status while the repository answers", async () => {
    let resolve: (value: VehicleLookup) => void = () => {};
    renderVehicle("/garage/ae86-demo", repositoryWith(() => new Promise((r) => (resolve = r))));
    expect(await screen.findByRole("status")).toHaveTextContent("Loading the technical sheet…");
    resolve({ status: "ok", vehicleId: "ae86-demo", manifest });
    expect(await screen.findByRole("heading", { level: 1, name: NAME })).toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("handles an unknown vehicle", async () => {
    renderVehicle("/garage/unknown-car");
    expect(await screen.findByRole("heading", { level: 1, name: "Vehicle not found" })).toBeInTheDocument();
    expect(screen.getByText(/“unknown-car”/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to the garage" })).toHaveAttribute("href", "/garage");
    expect(screen.queryByRole("link", { name: "Explore in 3D" })).not.toBeInTheDocument();
  });

  it("refuses an invalid package", async () => {
    const broken = clone(manifestJson) as Record<string, unknown>;
    delete broken.vehicle;
    renderVehicle("/garage/ae86-demo", new StaticIvfRepository({ "ae86-demo": broken }));
    expect(
      await screen.findByRole("heading", { level: 1, name: "This vehicle package could not be opened" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Specifications" })).not.toBeInTheDocument();
  });

  it("handles a repository error and retries", async () => {
    const user = userEvent.setup();
    const getVehicle = vi
      .fn<VehicleRepository["getVehicle"]>()
      .mockRejectedValueOnce(new Error("network down"))
      .mockResolvedValue({ status: "ok", vehicleId: "ae86-demo", manifest });
    renderVehicle("/garage/ae86-demo", { listVehicles: async () => [], getVehicle });

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Something went wrong while reading the vehicle package");
    expect(document.body).not.toHaveTextContent("network down");
    expect(await seriousViolations()).toEqual([]);

    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("heading", { level: 1, name: NAME })).toBeInTheDocument();
    expect(getVehicle).toHaveBeenCalledTimes(2);
  });

  it("is translated to pt-BR with locale number formatting", async () => {
    await i18n.changeLanguage("pt-BR");
    renderVehicle();
    expect(
      await screen.findByRole("heading", { level: 1, name: "Toyota AE86 Sprinter Trueno 4A-GE (demonstração)" }),
    ).toBeInTheDocument();
    const specs = screen.getByRole("region", { name: "Especificações" });
    const displacement = valueOf(specs, "Cilindrada");
    expect(displacement).toHaveTextContent("1.587 cm³");
    expect(displacement).toHaveTextContent("Fonte: [1]");
    expect(within(displacement).getByRole("button", { name: "Não verificado" })).toBeInTheDocument();
    expect(screen.getByRole("list", { name: "Referências numeradas" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Créditos e licenças" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Explorar em 3D" })).toBeInTheDocument();
    expect(screen.getByTestId("vehicle-demo-notice")).toHaveTextContent("Geometria demonstrativa — não é réplica exata");
  });

  it.each(["en", "pt-BR"])("the /garage/:vehicleId route (%s) has no serious or critical axe violations", async (language) => {
    await i18n.changeLanguage(language);
    const router = createMemoryRouter(routes, { initialEntries: ["/garage/ae86-demo"] });
    render(<RouterProvider router={router} />);
    await screen.findByRole("heading", {
      level: 1,
      name: language === "en" ? NAME : "Toyota AE86 Sprinter Trueno 4A-GE (demonstração)",
    });
    expect(await seriousViolations()).toEqual([]);
  });

  it("the not-found state has no serious or critical axe violations", async () => {
    renderVehicle("/garage/unknown-car");
    await screen.findByRole("heading", { level: 1, name: "Vehicle not found" });
    expect(await seriousViolations()).toEqual([]);
  });
});
