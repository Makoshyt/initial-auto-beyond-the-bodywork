import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import manifest from "../../../../../packages/ivf-examples/ae86-demo/vehicle.ivf.json";
import { i18n } from "../../i18n/index.js";
import {
  DEFAULT_PLAYBACK_SPEED,
  type EngineAnimation,
  getEngineAnimation,
  useEnginePlaybackStore,
} from "./engineAnimation";
import { EngineAnimationControls } from "./EngineAnimationControls";
import { useExplorerStore } from "./store";

const animation = getEngineAnimation(manifest) as EngineAnimation;
const playback = () => useEnginePlaybackStore.getState();
const strokes = () =>
  within(screen.getByTestId("stroke-legend"))
    .getAllByRole("listitem")
    .map((item) => item.getAttribute("data-stroke"));

function preferReducedMotion() {
  vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
}

beforeEach(() => {
  playback().stop();
  playback().setSpeed(DEFAULT_PLAYBACK_SPEED);
  useExplorerStore.getState().reset();
});

afterEach(async () => {
  vi.unstubAllGlobals();
  await act(async () => {
    await i18n.changeLanguage("en");
  });
});

describe("EngineAnimationControls", () => {
  it("starts playing, toggles play/pause and stops when unmounted", async () => {
    const user = userEvent.setup();
    const { unmount } = render(<EngineAnimationControls animation={animation} />);
    expect(playback().playing).toBe(true);
    await user.click(screen.getByRole("button", { name: "Pause" }));
    expect(playback().playing).toBe(false);
    await user.click(screen.getByRole("button", { name: "Play" }));
    expect(playback().playing).toBe(true);
    unmount();
    expect(playback()).toMatchObject({ playing: false, angle: 0 });
  });

  it("starts paused under reduced motion, and can still be played", async () => {
    preferReducedMotion();
    const user = userEvent.setup();
    render(<EngineAnimationControls animation={animation} />);
    expect(playback().playing).toBe(false);
    expect(screen.getByRole("status")).toHaveTextContent("Paused. Crankshaft at 0° of 720°.");
    await user.click(screen.getByRole("button", { name: "Play" }));
    expect(playback().playing).toBe(true);
  });

  it("offers speeds from 0.25x to 1x", async () => {
    const user = userEvent.setup();
    render(<EngineAnimationControls animation={animation} />);
    const select = screen.getByRole("combobox", { name: "Speed" });
    expect(within(select).getAllByRole("option").map((o) => o.textContent)).toEqual(["0.25x", "0.5x", "0.75x", "1x"]);
    await user.selectOptions(select, "0.25");
    expect(playback().speed).toBe(0.25);
  });

  it("steps through the cycle and updates the stroke of each cylinder", async () => {
    const user = userEvent.setup();
    render(<EngineAnimationControls animation={animation} />);
    expect(strokes()).toEqual(["intake", "compression", "exhaust", "power"]);
    const next = screen.getByRole("button", { name: "Next step" });
    for (let i = 0; i < 4; i++) await user.click(next);
    expect(screen.getByRole("status")).toHaveTextContent("Paused. Crankshaft at 180° of 720°.");
    expect(strokes()).toEqual(["compression", "power", "intake", "exhaust"]);
    await user.click(screen.getByRole("button", { name: "Previous step" }));
    expect(strokes()).toEqual(["intake", "compression", "exhaust", "power"]);
    expect(screen.getByText("Firing order used by the animation: 1-3-4-2.")).toBeInTheDocument();
  });

  it("isolates the moving parts and shows everything again", async () => {
    const user = userEvent.setup();
    render(<EngineAnimationControls animation={animation} />);
    const button = screen.getByRole("button", { name: "Highlight moving parts", pressed: false });
    await user.click(button);
    expect(useExplorerStore.getState().isolatedIds).toEqual(animation.isolatableIds);
    expect(button).toHaveAttribute("aria-pressed", "true");
    await user.click(button);
    expect(useExplorerStore.getState().isolatedIds).toEqual([]);
  });

  it.each(["en", "pt-BR"])("has no serious or critical axe violations (%s)", async (language) => {
    await i18n.changeLanguage(language);
    const { container } = render(<EngineAnimationControls animation={animation} />);
    expect(screen.getByRole("button", { name: language === "en" ? "Pause" : "Pausar" })).toBeInTheDocument();
    const results = await axe.run(container, {
      resultTypes: ["violations"],
      rules: { "color-contrast": { enabled: false } },
    });
    expect(
      results.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => v.id),
    ).toEqual([]);
  });
});
