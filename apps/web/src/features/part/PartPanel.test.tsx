import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { IvfManifest } from "../../../../../packages/ivf/src/index.js";
import manifestJson from "../../../../../packages/ivf-examples/ae86-demo/vehicle.ivf.json";
import { i18n } from "../../i18n/index.js";
import { ComponentList } from "../explorer/ComponentList";
import { useExplorerStore } from "../explorer/store";
import { PANEL_MAX_VIEWPORT_FRACTION } from "./bottomSheet";
import { DESKTOP_MAX_WIDTH_CLASS, PANEL_MAX_WIDTH_PERCENT, PartPanel } from "./PartPanel";

// Older jsdom builds lack PointerEvent; a MouseEvent subclass carries clientY and pointerId.
if (typeof window.PointerEvent === "undefined") {
  class PointerEventPolyfill extends MouseEvent {
    readonly pointerId: number;
    constructor(type: string, init: PointerEventInit = {}) {
      super(type, init);
      this.pointerId = init.pointerId ?? 0;
    }
  }
  Object.defineProperty(window, "PointerEvent", { value: PointerEventPolyfill, configurable: true });
}

const manifest = manifestJson as unknown as IvfManifest;
const component = (id: string) => manifest.components.find((c) => c.id === id)!;

function renderPanel(source: Pick<IvfManifest, "systems" | "components" | "references"> = manifest) {
  return render(
    <>
      <ComponentList systems={source.systems} components={source.components} />
      <PartPanel systems={source.systems} components={source.components} references={source.references} />
    </>,
  );
}

beforeEach(() => useExplorerStore.getState().reset());
afterEach(async () => {
  useExplorerStore.getState().reset();
  await act(async () => {
    await i18n.changeLanguage("en");
  });
});

describe("PartPanel", () => {
  it("stays closed while nothing is selected", () => {
    renderPanel();
    expect(screen.queryByTestId("part-panel")).toBeNull();
    act(() => useExplorerStore.getState().select("not-a-component"));
    expect(screen.queryByTestId("part-panel")).toBeNull();
  });

  it("shows name, function, description, relations and symptoms with sources and status", () => {
    renderPanel();
    act(() => useExplorerStore.getState().select("engine-block"));
    const block = component("engine-block");
    const panel = screen.getByRole("dialog", { name: block.name.en });
    expect(panel).toHaveAttribute("aria-modal", "false");
    expect(within(panel).getByRole("heading", { level: 2, name: block.name.en })).toBeInTheDocument();
    expect(within(panel).getByText(block.function.en)).toBeInTheDocument();
    expect(within(panel).getByText(block.description.en)).toBeInTheDocument();

    const relations = within(panel).getByTestId("part-panel-relations");
    expect(within(relations).getByText(/Contains/)).toBeInTheDocument();
    expect(within(relations).getByRole("button", { name: `Select related part: ${component("crankshaft").name.en}` }))
      .toBeInTheDocument();

    const symptoms = within(panel).getByTestId("part-panel-symptoms");
    expect(within(symptoms).getByText(block.failureSymptoms![0]!.description.en)).toBeInTheDocument();
    expect(within(symptoms).getByText("Not verified")).toBeInTheDocument();

    // Every reference marker is a "[n] Title" link to the cited list inside the panel.
    const repairIndex = manifest.references.findIndex((r) => r.id === "toyota-4age-repair-manual");
    const repair = manifest.references[repairIndex]!;
    const links = within(panel).getAllByRole("link", { name: `[${repairIndex + 1}] ${repair.title}` });
    expect(links.length).toBeGreaterThanOrEqual(2);
    expect(links[0]).toHaveAttribute("href", `#part-ref-${repair.id}`);
    expect(panel.querySelector(`#part-ref-${repair.id}`)).toHaveTextContent(repair.title);
    expect(within(panel).getAllByText("Not verified").length).toBeGreaterThanOrEqual(3);
  });

  it("flags content without a source as not verified", () => {
    const base = component("engine-block");
    const lonely = {
      ...base,
      status: "verified" as const,
      sourceRefs: [],
      relations: [],
      failureSymptoms: [{ description: { en: "Rattle at idle." }, status: "verified" as const }],
    };
    renderPanel({ ...manifest, components: [lonely] });
    act(() => useExplorerStore.getState().select("engine-block"));
    const panel = screen.getByTestId("part-panel");
    expect(within(panel).queryByText("Verified")).toBeNull();
    expect(within(panel).getAllByText("Not verified").length).toBe(2);
    expect(within(panel).getAllByText("No source cited").length).toBe(2);
    expect(within(panel).getByText("The package declares no relations for this part.")).toBeInTheDocument();
  });

  it("moves focus to the title on open and back to the trigger on Esc", async () => {
    const user = userEvent.setup();
    renderPanel();
    const name = component("engine-block").name.en;
    const trigger = screen.getByRole("button", { name, pressed: false });
    await user.click(trigger);
    const title = screen.getByRole("heading", { level: 2, name });
    expect(title).toHaveFocus();

    await user.keyboard("{Escape}");
    expect(useExplorerStore.getState().selectedId).toBeNull();
    expect(screen.queryByTestId("part-panel")).toBeNull();
    expect(trigger).toHaveFocus();
  });

  it("closes with the close button and restores focus", async () => {
    const user = userEvent.setup();
    renderPanel();
    const name = component("crankshaft").name.en;
    const trigger = screen.getByRole("button", { name, pressed: false });
    await user.click(trigger);
    await user.click(screen.getByRole("button", { name: "Close part panel" }));
    expect(useExplorerStore.getState().selectedId).toBeNull();
    expect(screen.queryByTestId("part-panel")).toBeNull();
    expect(trigger).toHaveFocus();
  });

  it("selects the related part from a relation link and focuses its title", async () => {
    const user = userEvent.setup();
    renderPanel();
    act(() => useExplorerStore.getState().select("engine-block"));
    const crank = component("crankshaft").name.en;
    await user.click(screen.getByRole("button", { name: `Select related part: ${crank}` }));
    expect(useExplorerStore.getState().selectedId).toBe("crankshaft");
    expect(screen.getByRole("heading", { level: 2, name: crank })).toHaveFocus();
    expect(screen.getByRole("dialog", { name: crank })).toBeInTheDocument();
  });

  it("does not steal focus when the selection changes from the list", async () => {
    const user = userEvent.setup();
    renderPanel();
    act(() => useExplorerStore.getState().select("engine-block"));
    const other = screen.getByRole("button", { name: component("cylinder-head").name.en, pressed: false });
    await user.click(other);
    expect(useExplorerStore.getState().selectedId).toBe("cylinder-head");
    expect(other).toHaveFocus();
  });

  it("never covers more than 35% of the viewport width on desktop", () => {
    renderPanel();
    act(() => useExplorerStore.getState().select("engine-block"));
    expect(PANEL_MAX_VIEWPORT_FRACTION).toBeLessThanOrEqual(0.35);
    expect(DESKTOP_MAX_WIDTH_CLASS).toBe(`lg:max-w-[${PANEL_MAX_WIDTH_PERCENT}vw]`);
    expect(screen.getByTestId("part-panel").className.split(/\s+/)).toContain(DESKTOP_MAX_WIDTH_CLASS);
  });

  it("is a draggable bottom sheet on mobile: expand, collapse and swipe down to close", async () => {
    const user = userEvent.setup();
    renderPanel();
    act(() => useExplorerStore.getState().select("engine-block"));
    const panel = screen.getByTestId("part-panel");
    const handle = screen.getByTestId("part-panel-handle");
    expect(panel).toHaveAttribute("data-sheet-snap", "peek");
    expect(handle).toHaveAccessibleName("Expand part panel");

    await user.click(handle);
    expect(panel).toHaveAttribute("data-sheet-snap", "full");
    expect(handle).toHaveAttribute("aria-expanded", "true");
    handle.focus();
    await user.keyboard("{ArrowDown}");
    expect(panel).toHaveAttribute("data-sheet-snap", "peek");
    await user.keyboard("{ArrowUp}");
    expect(panel).toHaveAttribute("data-sheet-snap", "full");

    const height = window.innerHeight;
    fireEvent.pointerDown(handle, { pointerId: 1, clientY: 100, button: 0 });
    fireEvent.pointerMove(handle, { pointerId: 1, clientY: 100 + height });
    fireEvent.pointerUp(handle, { pointerId: 1, clientY: 100 + height });
    expect(useExplorerStore.getState().selectedId).toBeNull();
    expect(screen.queryByTestId("part-panel")).toBeNull();
  });

  it("drag up expands the sheet to full height", () => {
    renderPanel();
    act(() => useExplorerStore.getState().select("engine-block"));
    const handle = screen.getByTestId("part-panel-handle");
    const height = window.innerHeight;
    fireEvent.pointerDown(handle, { pointerId: 2, clientY: height, button: 0 });
    fireEvent.pointerMove(handle, { pointerId: 2, clientY: 0 });
    fireEvent.pointerUp(handle, { pointerId: 2, clientY: 0 });
    fireEvent.click(handle); // click that ends a drag does not toggle
    expect(screen.getByTestId("part-panel")).toHaveAttribute("data-sheet-snap", "full");
    expect(useExplorerStore.getState().selectedId).toBe("engine-block");
  });

  it("is translated to Brazilian Portuguese with the package texts", async () => {
    await act(async () => {
      await i18n.changeLanguage("pt-BR");
    });
    renderPanel();
    act(() => useExplorerStore.getState().select("engine-block"));
    const panel = screen.getByRole("dialog", { name: "Bloco do motor" });
    expect(within(panel).getByText("Abriga os cilindros e sustenta o virabrequim.")).toBeInTheDocument();
    expect(within(panel).getByRole("heading", { level: 3, name: "Relações mecânicas" })).toBeInTheDocument();
    expect(within(panel).getByRole("heading", { level: 3, name: "Possíveis sintomas de falha" })).toBeInTheDocument();
    expect(within(panel).getByRole("button", { name: "Fechar painel da peça" })).toBeInTheDocument();
    expect(within(panel).getAllByText("Não verificado").length).toBeGreaterThan(0);
  });

  it.each(["en", "pt-BR"] as const)("has no serious or critical axe violations in %s", async (language) => {
    await act(async () => {
      await i18n.changeLanguage(language);
    });
    const { container } = renderPanel();
    act(() => useExplorerStore.getState().select("engine-block"));
    const results = await axe.run(container, {
      resultTypes: ["violations"],
      rules: { "color-contrast": { enabled: false } },
    });
    const serious = results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
    expect(serious.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  });
});
