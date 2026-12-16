import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import manifest from "../../../../../packages/ivf-examples/ae86-demo/vehicle.ivf.json";
import { i18n } from "../../i18n/index.js";
import { ComponentList } from "./ComponentList";
import { localizeText } from "./localize";
import { useExplorerStore } from "./store";

const renderList = () => render(<ComponentList systems={manifest.systems} components={manifest.components} />);

beforeEach(() => useExplorerStore.getState().reset());
afterEach(async () => {
  useExplorerStore.getState().reset();
  await i18n.changeLanguage("en");
});

describe("ComponentList", () => {
  it("lists every selectable component as a toggle button, grouped by system", () => {
    renderList();
    const nav = screen.getByRole("navigation", { name: "Components" });
    for (const component of manifest.components) {
      expect(within(nav).getByRole("button", { name: component.name.en, pressed: false })).toBeInTheDocument();
    }
    for (const system of manifest.systems) {
      expect(within(nav).getByRole("heading", { level: 3, name: system.name.en })).toBeInTheDocument();
    }
  });

  it("selects and deselects with the keyboard, announcing the selection", async () => {
    const user = userEvent.setup();
    renderList();
    const hoodName = manifest.components.find((c) => c.id === "hood")!.name.en;
    const hood = screen.getByRole("button", { name: hoodName });
    hood.focus();
    await user.keyboard("{Enter}");
    expect(useExplorerStore.getState().selectedId).toBe("hood");
    expect(hood).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText(`Selected: ${hoodName}`)).toBeInTheDocument();

    await user.keyboard(" ");
    expect(useExplorerStore.getState().selectedId).toBeNull();
    expect(screen.getByText("No component selected.")).toBeInTheDocument();
  });

  it("Esc clears the selection; the clear button too", async () => {
    const user = userEvent.setup();
    renderList();
    const crank = manifest.components.find((c) => c.id === "crankshaft")!;
    await user.click(screen.getByRole("button", { name: crank.name.en }));
    expect(useExplorerStore.getState().selectedId).toBe("crankshaft");
    await user.keyboard("{Escape}");
    expect(useExplorerStore.getState().selectedId).toBeNull();

    const clear = screen.getByRole("button", { name: "Clear selection" });
    expect(clear).toBeDisabled();
    await user.click(screen.getByRole("button", { name: crank.name.en }));
    expect(clear).toBeEnabled();
    await user.click(clear);
    expect(useExplorerStore.getState().selectedId).toBeNull();
  });

  it("offers isolation only for components that declare it, and can show all again", async () => {
    const user = userEvent.setup();
    renderList();
    const crank = manifest.components.find((c) => c.id === "crankshaft")!;
    const shell = manifest.components.find((c) => c.id === "body-shell")!;
    expect(screen.queryByRole("button", { name: `Isolate ${shell.name.en}` })).toBeNull();

    const isolate = screen.getByRole("button", { name: `Isolate ${crank.name.en}`, pressed: false });
    await user.click(isolate);
    expect(useExplorerStore.getState().isolatedIds).toEqual(["crankshaft"]);
    expect(isolate).toHaveAttribute("aria-pressed", "true");

    await user.click(screen.getByRole("button", { name: "Show all parts" }));
    expect(useExplorerStore.getState().isolatedIds).toEqual([]);
    expect(screen.queryByRole("button", { name: "Show all parts" })).toBeNull();
  });

  it("follows the store (selection made in the 3D view)", () => {
    renderList();
    const piston = manifest.components.find((c) => c.id === "piston-2")!;
    expect(screen.getByRole("button", { name: piston.name.en })).toHaveAttribute("aria-pressed", "false");
    // Selecting through the store (as the canvas does) updates the list.
    act(() => useExplorerStore.getState().select("piston-2"));
    expect(screen.getByRole("button", { name: piston.name.en })).toHaveAttribute("aria-pressed", "true");
  });

  it("uses the localized names of the package in pt-BR", async () => {
    await i18n.changeLanguage("pt-BR");
    renderList();
    expect(screen.getByRole("navigation", { name: "Componentes" })).toBeInTheDocument();
    const crank = manifest.components.find((c) => c.id === "crankshaft")!;
    const name = localizeText(crank.name, "pt-BR");
    expect(screen.getByRole("button", { name })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: `Isolar ${name}` })).toBeInTheDocument();
  });

  it("only lists components declaring `select`", () => {
    const components = [
      { ...manifest.components[0]!, interactions: [{ type: "hide" }] },
      manifest.components[1]!,
    ];
    render(<ComponentList systems={manifest.systems} components={components} />);
    expect(screen.queryByRole("button", { name: components[0]!.name.en })).toBeNull();
    expect(screen.getByRole("button", { name: components[1]!.name.en })).toBeInTheDocument();
  });

  it.each(["en", "pt-BR"] as const)("has no serious or critical axe violations in %s", async (language) => {
    await i18n.changeLanguage(language);
    useExplorerStore.getState().select("crankshaft");
    useExplorerStore.getState().isolate(["crankshaft"]);
    const { container } = renderList();
    const results = await axe.run(container, {
      resultTypes: ["violations"],
      rules: { "color-contrast": { enabled: false } },
    });
    const serious = results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
    expect(serious.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  });
});

describe("localizeText", () => {
  it("picks exact language, primary subtag, English, then any value", () => {
    expect(localizeText({ en: "Hood", "pt-BR": "Capô" }, "pt-BR")).toBe("Capô");
    expect(localizeText({ en: "Hood", "pt-BR": "Capô" }, "pt")).toBe("Capô");
    expect(localizeText({ en: "Hood", "pt-BR": "Capô" }, "fr")).toBe("Hood");
    expect(localizeText({ en: "", ja: "x" }, "fr")).toBe("x");
    expect(localizeText(null, "en")).toBe("");
  });
});
