/**
 * Phase E6 acceptance: engine kinematics, Engine mode and API failures seen from the page.
 *
 * Everything starts from the `ae86-demo` package, so a change in the manifest that breaks the
 * mechanism fails here. Unit details live in engineKinematics.test.ts, modes.test.ts and
 * httpVehicleRepository.test.ts; the choice of data source in data/repositorySelection.test.tsx.
 */
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import manifest from "../../../../packages/ivf-examples/ae86-demo/vehicle.ivf.json";
import { type FetchLike, HttpVehicleRepository } from "../data/httpVehicleRepository";
import { VehicleRepositoryProvider } from "../data/VehicleRepositoryContext";
import { getCapabilities } from "../features/explorer/capabilities";
import {
  type EngineParams,
  getEngineParams,
  getEngineState,
  pistonPosition,
} from "../features/explorer/engineKinematics";
import { ModeToolbar } from "../features/explorer/ModeToolbar";
import { computeVisuals } from "../features/explorer/selection";
import { useExplorerStore } from "../features/explorer/store";
import { i18n } from "../i18n/index.js";
import { routes } from "../routes.js";

vi.mock("../features/explorer/webgl", () => ({ detectWebGL: () => false }));

/** Absolute tolerance of the kinematics checks (scene units or stroke progress). */
const TOLERANCE = 1e-9;

function expectClose(actual: number, expected: number) {
  expect(Math.abs(actual - expected), `${actual} ≈ ${expected}`).toBeLessThanOrEqual(TOLERANCE);
}

beforeEach(async () => {
  window.localStorage.clear();
  useExplorerStore.getState().reset();
  await i18n.changeLanguage("en");
});

describe("engine kinematics of the example package", () => {
  const params = getEngineParams(manifest) as EngineParams;
  const { crankRadius: r, rodLength: l } = params;

  it("x(0) = r + l and x(π) = l − r", () => {
    expectClose(pistonPosition(0, r, l), r + l);
    expectClose(pistonPosition(Math.PI, r, l), l - r);
  });

  it("fires 1-3-4-2: each power stroke starts at TDC, 180° after the previous one", () => {
    const FIRING_ORDER = [1, 3, 4, 2];
    expect(params.firingOrder).toEqual(FIRING_ORDER);

    FIRING_ORDER.forEach((firing, k) => {
      // Cylinder 1 starts its power stroke after one full crank turn (360°).
      const ignition = 2 * Math.PI + k * Math.PI;
      const pinAt = (theta: number) => getEngineState(theta, params).cylinders[firing - 1]!.pinY;

      const inPower = getEngineState(ignition, params).cylinders.filter((c) => c.stroke === "power");
      expect(inPower.map((c) => c.cylinder)).toEqual([firing]);
      expectClose(inPower[0]!.strokeProgress, 0);

      expectClose(pinAt(ignition), l + r);
      expect(pinAt(ignition + Math.PI / 2)).toBeLessThan(l + r);
      expectClose(pinAt(ignition + Math.PI), l - r);
    });
  });

  it("puts every cylinder in the right stroke during each half turn", () => {
    const strokes = [0, 1, 2, 3].map((halfTurn) =>
      getEngineState((halfTurn + 0.5) * Math.PI, params).cylinders.map((c) => c.stroke),
    );
    // Rows: half turns of the crankshaft. Columns: cylinders 1 to 4.
    expect(strokes).toEqual([
      ["intake", "compression", "exhaust", "power"],
      ["compression", "power", "intake", "exhaust"],
      ["power", "exhaust", "compression", "intake"],
      ["exhaust", "intake", "power", "compression"],
    ]);
  });
});

describe("Engine mode", () => {
  it("hides the body in the store, and Exterior shows it again", async () => {
    const user = userEvent.setup();
    const capabilities = getCapabilities(manifest);
    const { bodyIds } = capabilities;
    expect(bodyIds).toContain("hood");
    render(<ModeToolbar capabilities={capabilities} />);

    const modeButton = (mode: string) =>
      screen.getAllByRole("button").find((button) => button.getAttribute("data-mode") === mode)!;
    const visuals = () => computeVisuals(useExplorerStore.getState(), [...bodyIds, "crankshaft"], { bodyIds });

    expect(useExplorerStore.getState()).toMatchObject({ mode: "exterior", bodyVisible: true });
    expect([...visuals().values()]).not.toContain("hidden");

    await user.click(modeButton("engine"));
    expect(useExplorerStore.getState()).toMatchObject({ mode: "engine", bodyVisible: false });
    for (const id of bodyIds) expect(visuals().get(id), id).toBe("hidden");
    expect(visuals().get("crankshaft")).toBe("normal");

    await user.click(modeButton("exterior"));
    expect(useExplorerStore.getState()).toMatchObject({ mode: "exterior", bodyVisible: true });
    expect([...visuals().values()]).not.toContain("hidden");
  });
});

describe("explorer page when the API times out", () => {
  it("shows the error with a retry that works", async () => {
    let calls = 0;
    const fetch: FetchLike = (_url, init) => {
      calls += 1;
      if (calls > 1) return Promise.resolve(new Response(JSON.stringify({ ...manifest, id: "api-car" })));
      return new Promise((_resolve, reject) => {
        init.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
      });
    };
    const repository = new HttpVehicleRepository("https://api.example.invalid/api/v1", { fetch, timeoutMs: 20 });
    const router = createMemoryRouter(routes, { initialEntries: ["/explore/api-car"] });
    render(
      <VehicleRepositoryProvider repository={repository}>
        <RouterProvider router={router} />
      </VehicleRepositoryProvider>,
    );

    expect(
      await screen.findByRole("heading", { level: 1, name: "The explorer could not be loaded" }),
    ).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Explore api-car" })).toBeInTheDocument();
    expect(calls).toBe(2);
  });
});
