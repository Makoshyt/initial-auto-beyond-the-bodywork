import { render, screen } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { BRAND_COLORS } from "../../../tools/brand/icons.js";
import { contrastRatio, palette, WCAG } from "./design/tokens.js";
import { routes } from "./routes.js";

describe("brand identity in the web app", () => {
  it("brand colors are the design-token palette values", () => {
    expect(BRAND_COLORS.carbon).toBe(palette.carbon);
    expect(BRAND_COLORS.editorial).toBe(palette.editorial);
    expect(BRAND_COLORS.signal).toBe(palette.signal);
  });

  it("logo and track lines meet non-text contrast (WCAG 1.4.11) on the carbon background", () => {
    expect(contrastRatio(BRAND_COLORS.editorial, BRAND_COLORS.carbon)).toBeGreaterThanOrEqual(WCAG.NON_TEXT);
    expect(contrastRatio(BRAND_COLORS.signal, BRAND_COLORS.carbon)).toBeGreaterThanOrEqual(WCAG.NON_TEXT);
  });

  it("the header home link shows the logotype with an accessible name", async () => {
    const router = createMemoryRouter(routes, { initialEntries: ["/about"] });
    render(<RouterProvider router={router} />);
    await screen.findByRole("heading", { level: 1 });
    const home = screen.getByRole("link", { name: "INITIAL AUTO" });
    expect(home).toHaveAttribute("href", "/");
    const logo = screen.getByRole("img", { name: "INITIAL AUTO" });
    expect(home).toContainElement(logo);
    expect(logo).toHaveAttribute("src", "/logo.svg");
  });
});
