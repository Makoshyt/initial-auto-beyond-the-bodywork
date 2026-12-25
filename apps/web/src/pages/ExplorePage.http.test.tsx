/** Explorer route fed by HttpVehicleRepository (fake fetch, no WebGL). */
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import manifest from "../../../../packages/ivf-examples/ae86-demo/vehicle.ivf.json";
import { type FetchLike, HttpVehicleRepository } from "../data/httpVehicleRepository";
import { VehicleRepositoryProvider } from "../data/VehicleRepositoryContext";
import { i18n } from "../i18n/index.js";
import { routes } from "../routes.js";

vi.mock("../features/explorer/webgl", () => ({ detectWebGL: () => false }));

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

function renderExplorer(fetch: FetchLike) {
  const repository = new HttpVehicleRepository("https://api.example.invalid/api/v1", { fetch, onInvalid: () => undefined });
  const router = createMemoryRouter(routes, { initialEntries: ["/explore/api-car"] });
  render(
    <VehicleRepositoryProvider repository={repository}>
      <RouterProvider router={router} />
    </VehicleRepositoryProvider>,
  );
}

beforeEach(async () => {
  window.localStorage.clear();
  await i18n.changeLanguage("en");
});

describe("ExplorePage with the catalog API", () => {
  it("shows the loading state and then a vehicle that is not bundled with the app", async () => {
    let answer: (response: Response) => void = () => undefined;
    const pending = new Promise<Response>((resolve) => {
      answer = resolve;
    });
    renderExplorer(() => pending);
    expect(await screen.findByText("Loading the vehicle package…")).toHaveAttribute("role", "status");
    answer(json({ ...manifest, id: "api-car" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Explore api-car" })).toBeInTheDocument();
    expect(screen.getByTestId("demo-geometry-label")).toBeInTheDocument();
  });

  it("offers a retry when the API fails", async () => {
    let calls = 0;
    renderExplorer(async () => (++calls === 1 ? json({}, 503) : json({ ...manifest, id: "api-car" })));
    expect(await screen.findByRole("heading", { level: 1, name: "The explorer could not be loaded" })).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Explore api-car" })).toBeInTheDocument();
  });

  it("shows the friendly message when the API does not know the vehicle", async () => {
    renderExplorer(async () => json({}, 404));
    expect(await screen.findByTestId("explore-not-found")).toBeInTheDocument();
  });

  it("does not open a package that fails validation", async () => {
    renderExplorer(async () => json({ ivfVersion: "0.1", id: "api-car" }));
    expect(await screen.findByTestId("explore-invalid")).toBeInTheDocument();
  });
});
