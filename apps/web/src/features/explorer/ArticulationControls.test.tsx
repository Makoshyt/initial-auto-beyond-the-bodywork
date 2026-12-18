import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import manifest from "../../../../../packages/ivf-examples/ae86-demo/vehicle.ivf.json";
import { i18n } from "../../i18n/index.js";
import { ArticulationControls } from "./ArticulationControls";
import { DEFAULT_EXPLORER_STATE, useExplorerStore } from "./store";

const renderControls = (components: typeof manifest.components = manifest.components) =>
  render(<ArticulationControls systems={manifest.systems} components={components} />);

beforeEach(() => useExplorerStore.getState().reset());
afterEach(async () => {
  useExplorerStore.getState().reset();
  await i18n.changeLanguage("en");
});

describe("ArticulationControls", () => {
  it("renders a labelled 0..1 range slider for the exploded view", () => {
    renderControls();
    const slider = screen.getByRole("slider", { name: "Exploded view" });
    expect(slider).toHaveAttribute("type", "range");
    expect(slider).toHaveAttribute("min", "0");
    expect(slider).toHaveAttribute("max", "1");
    expect(slider).toHaveValue("0");
    expect(slider).toHaveAttribute("aria-valuetext", "0% exploded");
  });

  it("moving the slider updates the explode factor, and back to 0 reassembles", () => {
    renderControls();
    const slider = screen.getByRole("slider", { name: "Exploded view" });
    fireEvent.change(slider, { target: { value: "0.6" } });
    expect(useExplorerStore.getState().explode).toBeCloseTo(0.6);
    expect(screen.getByTestId("explode-value")).toHaveTextContent("60%");
    expect(slider).toHaveAttribute("aria-valuetext", "60% exploded");
    fireEvent.change(slider, { target: { value: "0" } });
    expect(useExplorerStore.getState().explode).toBe(0);
  });

  it("toggles hide body, open hood and open doors as pressed buttons", async () => {
    const user = userEvent.setup();
    renderControls();
    const body = screen.getByRole("button", { name: "Hide body", pressed: false });
    await user.click(body);
    expect(useExplorerStore.getState().bodyVisible).toBe(false);
    expect(body).toHaveAttribute("aria-pressed", "true");

    const hood = screen.getByRole("button", { name: "Open hood", pressed: false });
    await user.click(hood);
    expect(useExplorerStore.getState().openings.hood).toBe(1);
    expect(hood).toHaveAttribute("aria-pressed", "true");
    await user.click(hood);
    expect(useExplorerStore.getState().openings.hood).toBe(0);

    const doors = screen.getByRole("button", { name: "Open doors", pressed: false });
    await user.click(doors);
    expect(useExplorerStore.getState().openings).toMatchObject({ "door-left": 1, "door-right": 1 });
    expect(doors).toHaveAttribute("aria-pressed", "true");
  });

  it("Restore returns the explorer to its initial state", async () => {
    const user = userEvent.setup();
    renderControls();
    const restore = screen.getByRole("button", { name: "Restore" });
    expect(restore).toBeDisabled();

    act(() => {
      const s = useExplorerStore.getState();
      s.setExplode(0.9);
      s.setOpening("hood", 1);
      s.toggleBody();
      s.select("crankshaft");
      s.isolate(["crankshaft"]);
    });
    expect(restore).toBeEnabled();
    await user.click(restore);

    const state = useExplorerStore.getState();
    expect(state.explode).toBe(0);
    expect(state.openings).toEqual({});
    expect(state.bodyVisible).toBe(true);
    expect(state.selectedId).toBeNull();
    expect(state.isolatedIds).toEqual([]);
    expect(state.mode).toBe(DEFAULT_EXPLORER_STATE.mode);
    expect(screen.getByRole("slider", { name: "Exploded view" })).toHaveValue("0");
    expect(restore).toBeDisabled();
  });

  it("shows only the controls the package declares", () => {
    const engineOnly = manifest.components.filter((c) => c.system === "engine");
    renderControls(engineOnly);
    expect(screen.getByRole("slider", { name: "Exploded view" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Hide body" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Open hood" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Open doors" })).toBeNull();
    expect(screen.getByRole("button", { name: "Restore" })).toBeInTheDocument();
  });

  it("hides the slider when no component declares an explode offset", () => {
    const flat = manifest.components.map((c) => ({ ...c, explodeOffset: [0, 0, 0] }));
    renderControls(flat);
    expect(screen.queryByRole("slider")).toBeNull();
    expect(screen.getByRole("button", { name: "Open hood" })).toBeInTheDocument();
  });

  it("is translated in pt-BR", async () => {
    await i18n.changeLanguage("pt-BR");
    renderControls();
    expect(screen.getByRole("slider", { name: "Vista explodida" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Ocultar carroceria" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Abrir capô" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Abrir portas" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Restaurar" })).toBeInTheDocument();
  });

  it.each(["en", "pt-BR"] as const)("has no serious or critical axe violations in %s", async (language) => {
    await i18n.changeLanguage(language);
    useExplorerStore.getState().setExplode(0.4);
    const { container } = renderControls();
    const results = await axe.run(container, {
      resultTypes: ["violations"],
      rules: { "color-contrast": { enabled: false } },
    });
    const serious = results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
    expect(serious.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  });
});
