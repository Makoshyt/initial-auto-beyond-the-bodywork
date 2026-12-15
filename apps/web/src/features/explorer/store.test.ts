import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  DEFAULT_EXPLORER_STATE,
  clamp01,
  createExplorerStore,
  isComponentVisible,
  selectOpening,
  useExplorerStore,
  type ExplorerSnapshot,
} from "./store";

function snapshot(state: ExplorerSnapshot): ExplorerSnapshot {
  const { mode, selectedId, isolatedIds, bodyVisible, openings, explode, cameraId } = state;
  return { mode, selectedId, isolatedIds, bodyVisible, openings, explode, cameraId };
}

describe("explorer store — initial state", () => {
  it("starts in exterior mode with nothing selected, body visible and everything closed", () => {
    const store = createExplorerStore();
    expect(snapshot(store.getState())).toEqual({
      mode: "exterior",
      selectedId: null,
      isolatedIds: [],
      bodyVisible: true,
      openings: {},
      explode: 0,
      cameraId: null,
    });
    expect(snapshot(store.getState())).toEqual(DEFAULT_EXPLORER_STATE);
  });

  it("accepts sanitized overrides (e.g. initial camera from the package)", () => {
    const store = createExplorerStore({
      cameraId: "exterior-three-quarter",
      explode: 5,
      openings: { hood: -1 },
    });
    const s = store.getState();
    expect(s.cameraId).toBe("exterior-three-quarter");
    expect(s.explode).toBe(1);
    expect(s.openings).toEqual({ hood: 0 });
  });

  it("stores are independent", () => {
    const a = createExplorerStore();
    const b = createExplorerStore();
    a.getState().select("hood");
    a.getState().isolate(["hood"]);
    expect(b.getState().selectedId).toBeNull();
    expect(b.getState().isolatedIds).toEqual([]);
  });
});

describe("explorer store — actions", () => {
  it("changes mode and ignores unknown modes", () => {
    const store = createExplorerStore();
    store.getState().setMode("engine");
    expect(store.getState().mode).toBe("engine");
    store.getState().setMode("warp" as never);
    expect(store.getState().mode).toBe("engine");
  });

  it("selects and deselects a component", () => {
    const store = createExplorerStore();
    store.getState().select("engine-block");
    expect(store.getState().selectedId).toBe("engine-block");
    store.getState().select(null);
    expect(store.getState().selectedId).toBeNull();
    store.getState().select("");
    expect(store.getState().selectedId).toBeNull();
  });

  it("isolates, toggles and clears isolation without duplicates", () => {
    const store = createExplorerStore();
    store.getState().isolate(["piston-1", "piston-1", "rod-1"]);
    expect(store.getState().isolatedIds).toEqual(["piston-1", "rod-1"]);
    store.getState().toggleIsolated("rod-1");
    expect(store.getState().isolatedIds).toEqual(["piston-1"]);
    store.getState().toggleIsolated("crankshaft");
    expect(store.getState().isolatedIds).toEqual(["piston-1", "crankshaft"]);
    store.getState().clearIsolation();
    expect(store.getState().isolatedIds).toEqual([]);
  });

  it("hides and shows the body", () => {
    const store = createExplorerStore();
    store.getState().toggleBody();
    expect(store.getState().bodyVisible).toBe(false);
    store.getState().setBodyVisible(true);
    expect(store.getState().bodyVisible).toBe(true);
  });

  it("keeps hood and door openings in 0..1 and toggles them", () => {
    const store = createExplorerStore();
    store.getState().setOpening("hood", 0.4);
    store.getState().setOpening("door-left", 3);
    store.getState().setOpening("door-right", Number.NaN);
    expect(store.getState().openings).toEqual({ hood: 0.4, "door-left": 1, "door-right": 0 });
    store.getState().toggleOpening("hood");
    expect(selectOpening(store.getState(), "hood")).toBe(1);
    store.getState().toggleOpening("hood");
    expect(selectOpening(store.getState(), "hood")).toBe(0);
    expect(selectOpening(store.getState(), "unknown")).toBe(0);
  });

  it("keeps the explode factor in 0..1 and is reversible", () => {
    const store = createExplorerStore();
    store.getState().setExplode(0.75);
    expect(store.getState().explode).toBe(0.75);
    store.getState().setExplode(-2);
    expect(store.getState().explode).toBe(0);
    store.getState().setExplode(Infinity);
    expect(store.getState().explode).toBe(0);
    store.getState().setExplode(2);
    expect(store.getState().explode).toBe(1);
  });

  it("sets and clears the camera preset", () => {
    const store = createExplorerStore();
    store.getState().setCamera("engine-bay");
    expect(store.getState().cameraId).toBe("engine-bay");
    store.getState().setCamera(null);
    expect(store.getState().cameraId).toBeNull();
  });
});

describe("explorer store — reset()", () => {
  it("restores the whole initial state after any change", () => {
    const store = createExplorerStore();
    const s = store.getState();
    s.setMode("exploded");
    s.select("crankshaft");
    s.isolate(["crankshaft"]);
    s.setBodyVisible(false);
    s.setOpening("hood", 1);
    s.setOpening("door-left", 0.5);
    s.setExplode(1);
    s.setCamera("exploded-engine");

    store.getState().reset();
    expect(snapshot(store.getState())).toEqual(DEFAULT_EXPLORER_STATE);
  });

  it("restores the configured initial state, not the global default", () => {
    const overrides = { cameraId: "exterior-three-quarter" };
    const store = createExplorerStore(overrides);
    overrides.cameraId = "mutated-later";
    store.getState().setCamera("engine-bay");
    store.getState().reset();
    expect(store.getState().cameraId).toBe("exterior-three-quarter");
  });

  it("does not share mutable references between resets", () => {
    const store = createExplorerStore();
    store.getState().reset();
    const first = store.getState().isolatedIds;
    store.getState().reset();
    expect(store.getState().isolatedIds).not.toBe(first);
    expect(Object.isFrozen(DEFAULT_EXPLORER_STATE)).toBe(true);
  });

  it("the app-wide hook store also resets", () => {
    useExplorerStore.getState().setExplode(0.5);
    useExplorerStore.getState().select("hood");
    useExplorerStore.getState().reset();
    expect(snapshot(useExplorerStore.getState())).toEqual(DEFAULT_EXPLORER_STATE);
  });
});

describe("explorer store — helpers", () => {
  it("clamp01", () => {
    expect(clamp01(0.3)).toBe(0.3);
    expect(clamp01(-0.1)).toBe(0);
    expect(clamp01(1.1)).toBe(1);
    expect(clamp01(Number.NaN)).toBe(0);
  });

  it("visibility combines isolation and body visibility", () => {
    const store = createExplorerStore();
    expect(isComponentVisible(store.getState(), "hood", { isBody: true })).toBe(true);
    store.getState().setBodyVisible(false);
    expect(isComponentVisible(store.getState(), "hood", { isBody: true })).toBe(false);
    expect(isComponentVisible(store.getState(), "engine-block")).toBe(true);
    store.getState().isolate(["piston-1"]);
    expect(isComponentVisible(store.getState(), "piston-1")).toBe(true);
    expect(isComponentVisible(store.getState(), "engine-block")).toBe(false);
  });

  it("is pure logic: does not import three or react-three", () => {
    const source = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "store.ts"), "utf8");
    expect(source).not.toMatch(/from\s+["'](three|@react-three\/[^"']+)["']/);
  });
});
