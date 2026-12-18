/**
 * Non-WebGL fallback (F9): static illustration, every component grouped by system and
 * the same part panel, in English and Portuguese, without axe serious violations.
 */
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import manifest from "../../../../../packages/ivf-examples/ae86-demo/vehicle.ivf.json";
import { i18n } from "../../i18n/index.js";
import { PartPanel } from "../part/PartPanel";
import { ExplorerFallback, type ExplorerFallbackProps } from "./ExplorerFallback";
import type { FallbackReason } from "./renderMode";
import { useExplorerStore } from "./store";

/* eslint-disable @typescript-eslint/no-explicit-any */
const m = manifest as any;

function renderFallback(reason: FallbackReason, props: Partial<ExplorerFallbackProps> = {}, source = m) {
  return render(
    <main>
      <h1>Explorer</h1>
      <ExplorerFallback reason={reason} systems={source.systems} components={source.components} {...props} />
      <PartPanel systems={source.systems} components={source.components} references={source.references} allSelectable />
    </main>,
  );
}

async function seriousViolations() {
  const results = await axe.run(document.body, {
    resultTypes: ["violations"],
    rules: { "color-contrast": { enabled: false } },
  });
  return results.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => v.id);
}

beforeEach(() => useExplorerStore.getState().reset());
afterEach(async () => {
  useExplorerStore.getState().reset();
  await act(async () => {
    await i18n.changeLanguage("en");
  });
});

describe("ExplorerFallback", () => {
  it("shows the static illustration without any canvas", () => {
    renderFallback("unsupported");
    const figure = screen.getByTestId("explorer-fallback-illustration");
    expect(within(figure).getByRole("img", { name: "Side silhouette of the demonstration vehicle" })).toBeInTheDocument();
    expect(document.querySelector("canvas")).toBeNull();
  });

  it("lists every component grouped by its system, without isolate toggles", () => {
    renderFallback("unsupported");
    const nav = screen.getByRole("navigation", { name: "Components" });
    for (const system of m.systems) {
      const members = m.components.filter((c: any) => c.system === system.id);
      if (members.length === 0) continue;
      const heading = within(nav).getByRole("heading", { level: 3, name: system.name.en });
      const group = heading.closest("section") as HTMLElement;
      for (const component of members) {
        expect(within(group).getByRole("button", { name: component.name.en, pressed: false })).toBeInTheDocument();
      }
    }
    expect(within(nav).queryByRole("button", { name: /^Isolate / })).toBeNull();
  });

  it("also lists components that do not declare `select`", () => {
    const components = m.components.map((c: any) =>
      c.id === "crankshaft" ? { ...c, interactions: (c.interactions ?? []).filter((i: any) => i.type !== "select") } : c,
    );
    renderFallback("unsupported", {}, { ...m, components });
    const crank = m.components.find((c: any) => c.id === "crankshaft");
    expect(screen.getByRole("button", { name: crank.name.en })).toBeInTheDocument();
  });

  it("opens the same part panel with the educational content", async () => {
    const user = userEvent.setup();
    renderFallback("unsupported");
    const block = m.components.find((c: any) => c.id === "engine-block");
    await user.click(screen.getByRole("button", { name: block.name.en, pressed: false }));
    const panel = screen.getByRole("dialog", { name: block.name.en });
    expect(within(panel).getByText(block.function.en)).toBeInTheDocument();
    expect(within(panel).getByText(block.description.en)).toBeInTheDocument();
    expect(within(panel).getByTestId("part-panel-relations")).toBeInTheDocument();
    expect(within(panel).getByTestId("part-panel-symptoms")).toBeInTheDocument();
    expect(within(panel).getByTestId("part-panel-sources")).toBeInTheDocument();
  });

  it("explains each reason and offers the matching way back to 3D", async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn();
    const onExitLite = vi.fn();

    const { unmount } = renderFallback("unsupported", { onRetry, onExitLite });
    expect(screen.getByRole("status")).toHaveTextContent("3D view unavailable");
    expect(screen.queryByRole("button", { name: "Try the 3D view again" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Back to the 3D view" })).toBeNull();
    unmount();

    const second = renderFallback("context-lost", { onRetry, onExitLite });
    expect(screen.getByRole("status")).toHaveTextContent("3D view interrupted");
    await user.click(screen.getByRole("button", { name: "Try the 3D view again" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
    second.unmount();

    renderFallback("lite", { onRetry, onExitLite });
    expect(screen.getByRole("status")).toHaveTextContent("Lite mode");
    await user.click(screen.getByRole("button", { name: "Back to the 3D view" }));
    expect(onExitLite).toHaveBeenCalledTimes(1);
  });

  it("is translated to Brazilian Portuguese", async () => {
    await act(async () => {
      await i18n.changeLanguage("pt-BR");
    });
    renderFallback("context-lost", { onRetry: () => undefined });
    expect(screen.getByRole("status")).toHaveTextContent("Vista 3D interrompida");
    expect(screen.getByRole("button", { name: "Tentar a vista 3D novamente" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Explorador sem 3D" })).toBeInTheDocument();
  });

  it.each(["en", "pt-BR"])("has no serious or critical axe violations (%s), with the panel open", async (language) => {
    await act(async () => {
      await i18n.changeLanguage(language);
    });
    renderFallback("unsupported");
    expect(await seriousViolations()).toEqual([]);
    act(() => useExplorerStore.getState().select("engine-block"));
    expect(screen.getByTestId("part-panel")).toBeInTheDocument();
    expect(await seriousViolations()).toEqual([]);
  });
});
