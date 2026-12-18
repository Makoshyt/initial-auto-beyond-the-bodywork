import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { routes } from "./routes.js";
import { isValidVehicleId } from "./vehicleId.js";

function renderAt(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(<RouterProvider router={router} />);
  return router;
}

describe("app routes", () => {
  it.each([
    ["/", "Beyond the Bodywork"],
    ["/garage", "Garage"],
    ["/garage/ae86-demo", "Toyota AE86 Sprinter Trueno 4A-GE (demonstration)"],
    ["/explore/ae86-demo", "Explore ae86-demo"],
    ["/about", "About"],
  ])("renders %s lazily", async (path, heading) => {
    renderAt(path);
    expect(await screen.findByRole("heading", { level: 1, name: heading })).toBeInTheDocument();
  });

  it("renders the shell (skip link, navigation, main landmark)", async () => {
    renderAt("/");
    await screen.findByRole("heading", { level: 1 });
    expect(screen.getByRole("link", { name: "Skip to content" })).toHaveAttribute("href", "#main");
    const nav = screen.getByRole("navigation", { name: "Main" });
    expect(nav).toBeInTheDocument();
    expect(screen.getByRole("main")).toHaveAttribute("id", "main");
  });

  it.each(["/does-not-exist", "/garage/a/b", "/garage/Bad_ID", "/explore/..%2Fetc", "/explore/-x"])(
    "renders the 404 page for %s",
    async (path) => {
      renderAt(path);
      expect(
        await screen.findByRole("heading", { level: 1, name: "Page not found" }),
      ).toBeInTheDocument();
    },
  );

  it("navigates from the landing to the garage and to a vehicle", async () => {
    const user = userEvent.setup();
    const router = renderAt("/");
    await user.click(await screen.findByRole("link", { name: "Enter the garage" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Garage" })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/garage");

    await act(async () => {
      await router.navigate("/garage/ae86-demo");
    });
    await user.click(await screen.findByRole("link", { name: "Explore in 3D" }));
    expect(router.state.location.pathname).toBe("/explore/ae86-demo");
    expect(
      await screen.findByRole("heading", { level: 1, name: "Explore ae86-demo" }),
    ).toBeInTheDocument();
  });

  it("marks the active navigation link", async () => {
    renderAt("/about");
    await screen.findByRole("heading", { level: 1, name: "About" });
    expect(screen.getByRole("link", { name: "About" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Garage" })).not.toHaveAttribute("aria-current");
  });
});

describe("isValidVehicleId", () => {
  it.each(["ae86-demo", "a", "rx7-fd3s", "x".repeat(64)])("accepts %s", (id) => {
    expect(isValidVehicleId(id)).toBe(true);
  });

  it.each([undefined, "", "AE86", "a_b", "-a", "a-", "a--b", "../x", "a b", "x".repeat(65)])(
    "rejects %s",
    (id) => {
      expect(isValidVehicleId(id)).toBe(false);
    },
  );
});
