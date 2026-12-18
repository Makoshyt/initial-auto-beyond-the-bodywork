/**
 * /explore/:vehicleId with the REAL lazy viewer and a mocked React Three Fiber Canvas
 * (no WebGL in jsdom). The Canvas stand-in does not render its children, so no R3F
 * hook runs; drei is stubbed for the same reason.
 */
import { render, screen } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useExplorerStore } from "../features/explorer/store";
import { i18n } from "../i18n/index.js";
import { routes } from "../routes.js";

/* eslint-disable @typescript-eslint/no-explicit-any */
const state = vi.hoisted(() => ({ canvasRenders: 0 }));

vi.mock("../features/explorer/webgl", () => ({ detectWebGL: () => true }));

vi.mock("@react-three/fiber", async () => {
  const React = await import("react");
  return {
    Canvas: (props: any) => {
      state.canvasRenders += 1;
      return React.createElement("div", { "data-testid": "r3f-canvas", "aria-label": props["aria-label"] });
    },
    useFrame: () => undefined,
    useThree: () => ({}),
  };
});

vi.mock("@react-three/drei", () => ({
  PerformanceMonitor: () => null,
  OrbitControls: () => null,
  Environment: () => null,
  Lightformer: () => null,
}));

function renderAt(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(<RouterProvider router={router} />);
  return router;
}

beforeEach(async () => {
  await i18n.changeLanguage("en");
  state.canvasRenders = 0;
  useExplorerStore.getState().reset();
});

afterEach(() => {
  useExplorerStore.getState().reset();
});

describe("/explore/:vehicleId with a mocked Canvas", () => {
  it("shows an error for a vehicle id that does not exist", async () => {
    renderAt("/explore/does-not-exist");
    expect(await screen.findByRole("heading", { level: 1, name: "Vehicle not found" })).toBeInTheDocument();
    expect(screen.getByTestId("explore-not-found")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to the garage" })).toHaveAttribute("href", "/garage");
    expect(screen.queryByTestId("r3f-canvas")).toBeNull();
    expect(screen.queryByTestId("explorer-viewer")).toBeNull();
    expect(screen.queryByRole("toolbar")).toBeNull();
    expect(state.canvasRenders).toBe(0);
  });

  it("mounts the viewer canvas for the existing example vehicle", async () => {
    renderAt("/explore/ae86-demo");
    // The lazy viewer chunk (three.js, Scene…) is transformed on first use: allow time.
    expect(await screen.findByTestId("r3f-canvas", {}, { timeout: 8000 })).toBeInTheDocument();
    expect(screen.getByTestId("explorer-viewer")).toBeInTheDocument();
    expect(screen.getByTestId("demo-geometry-label")).toBeInTheDocument();
    expect(screen.queryByTestId("explore-not-found")).toBeNull();
  });
});
