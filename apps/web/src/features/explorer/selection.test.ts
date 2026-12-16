import { Raycaster, Vector3 } from "three";
import { afterEach, describe, expect, it } from "vitest";
import manifest from "../../../../../packages/ivf-examples/ae86-demo/vehicle.ivf.json";
import { getCapabilities } from "./capabilities";
import { buildAe86Demo } from "./procedural/ae86Demo";
import {
  buildNodeIndex,
  CLICK_MOVE_TOLERANCE_PX,
  componentIdFromObject,
  componentVisual,
  computeVisuals,
  FINE_HOVER_QUERY,
  isClearSelectionKey,
  isClickGesture,
  isObjectVisible,
  isVisualPickable,
  pickComponent,
  supportsFineHover,
} from "./selection";
import { DEFAULT_EXPLORER_STATE } from "./store";

const index = buildNodeIndex(manifest.components);
const caps = getCapabilities(manifest);
const base = { selectedId: null, isolatedIds: [] as string[], bodyVisible: true };

const models: Array<{ dispose(): void }> = [];
function model() {
  const m = buildAe86Demo();
  models.push(m);
  return m;
}
afterEach(() => {
  for (const m of models.splice(0)) m.dispose();
});

describe("buildNodeIndex", () => {
  it("maps every nodeName of the example to its component id", () => {
    expect(index.size).toBe(manifest.components.length);
    expect(index.get("Body_Hood")).toBe("hood");
    expect(index.get("Engine_Piston_3")).toBe("piston-3");
  });

  it("ignores invalid input and keeps the first declaration of a nodeName", () => {
    expect(buildNodeIndex(null).size).toBe(0);
    expect(buildNodeIndex(undefined).size).toBe(0);
    const built = buildNodeIndex([
      { id: "a", nodeName: "N" },
      { id: "b", nodeName: "N" },
      { id: "", nodeName: "X" },
      { id: "c", nodeName: "" },
      null as never,
    ]);
    expect([...built]).toEqual([["N", "a"]]);
  });
});

describe("componentIdFromObject", () => {
  it("maps every mesh of the procedural model to an IVF component", () => {
    const { root } = model();
    const found = new Set<string>();
    root.traverse((object) => {
      if ((object as { isMesh?: boolean }).isMesh) {
        const id = componentIdFromObject(object, index);
        expect(id, object.name).not.toBeNull();
        found.add(id as string);
      }
    });
    expect([...found].sort()).toEqual(manifest.components.map((c) => c.id).sort());
  });

  it("returns null for objects outside any component and survives cycles", () => {
    expect(componentIdFromObject({ name: "Viewer_Floor" }, index)).toBeNull();
    expect(componentIdFromObject(null, index)).toBeNull();
    const a: { name: string; parent?: unknown } = { name: "loop" };
    a.parent = a;
    expect(componentIdFromObject(a as never, index)).toBeNull();
  });

  it("does not trust names that are not declared nodeNames", () => {
    expect(componentIdFromObject({ name: "x", userData: { ivfNodeName: "__proto__" } }, index)).toBeNull();
  });
});

describe("pickComponent", () => {
  it("picks the first visible, pickable hit along a real ray", () => {
    const { root } = model();
    root.updateMatrixWorld(true);
    // From the front, slightly above the hood, looking straight back (−Z).
    const raycaster = new Raycaster(new Vector3(0, 0.99, 5), new Vector3(0, 0, -1));
    const hits = raycaster.intersectObject(root, true);
    expect(pickComponent(hits, index)).toBe("hood");

    // Hidden hood: the ray goes through it.
    const hood = root.getObjectByName("Body_Hood")!;
    hood.visible = false;
    expect(pickComponent(hits, index)).not.toBe("hood");
    hood.visible = true;

    // A predicate can exclude parts (e.g. dimmed by isolation).
    expect(pickComponent(hits, index, (id) => id !== "hood")).not.toBe("hood");
  });

  it("returns null without hits or pickable components", () => {
    expect(pickComponent([], index)).toBeNull();
    expect(pickComponent(undefined, index)).toBeNull();
    expect(pickComponent([{ object: { name: "Viewer_Floor" } }], index)).toBeNull();
    expect(pickComponent([{ object: { name: "Body_Hood" } }], index, () => false)).toBeNull();
  });

  it("checks visibility of every ancestor", () => {
    const parent = { name: "Body_Hood", visible: false };
    expect(isObjectVisible({ name: "mesh", parent })).toBe(false);
    expect(isObjectVisible({ name: "mesh", parent: { visible: true } })).toBe(true);
    expect(pickComponent([{ object: { name: "mesh", parent } }], index)).toBeNull();
  });
});

describe("visual state", () => {
  const bodyIds = new Set(caps.bodyIds);

  it("is normal by default and highlights the selection", () => {
    expect(componentVisual(DEFAULT_EXPLORER_STATE, "hood")).toBe("normal");
    expect(componentVisual({ ...base, selectedId: "hood" }, "hood")).toBe("selected");
    expect(componentVisual({ ...base, selectedId: "hood" }, "piston-1")).toBe("normal");
  });

  it("shows hover only for the hovered id, and selection wins over hover", () => {
    expect(componentVisual(base, "crankshaft", { hoveredId: "crankshaft" })).toBe("hovered");
    expect(componentVisual({ ...base, selectedId: "crankshaft" }, "crankshaft", { hoveredId: "crankshaft" })).toBe(
      "selected",
    );
  });

  it("dims (default) or hides the non-isolated parts", () => {
    const state = { ...base, isolatedIds: ["crankshaft"], selectedId: "piston-1" };
    expect(componentVisual(state, "crankshaft")).toBe("normal");
    expect(componentVisual(state, "piston-1")).toBe("dimmed");
    expect(componentVisual(state, "piston-1", { isolationStyle: "hide" })).toBe("hidden");
  });

  it("hides body parts when the body is hidden", () => {
    const state = { ...base, bodyVisible: false };
    expect(componentVisual(state, "body-shell", { bodyIds })).toBe("hidden");
    expect(componentVisual(state, "hood", { bodyIds: [...bodyIds] })).toBe("hidden");
    expect(componentVisual(state, "engine-block", { bodyIds })).toBe("normal");
  });

  it("computes a visual per id and only normal/hovered/selected are pickable", () => {
    const visuals = computeVisuals({ ...base, isolatedIds: ["rod-1"] }, ["rod-1", "rod-2"]);
    expect(visuals.get("rod-1")).toBe("normal");
    expect(visuals.get("rod-2")).toBe("dimmed");
    expect(isVisualPickable("normal")).toBe(true);
    expect(isVisualPickable("hovered")).toBe(true);
    expect(isVisualPickable("selected")).toBe(true);
    expect(isVisualPickable("dimmed")).toBe(false);
    expect(isVisualPickable("hidden")).toBe(false);
    expect(isVisualPickable(undefined)).toBe(false);
  });
});

describe("input rules", () => {
  it("treats small pointer travel as a click and drags as orbit", () => {
    expect(isClickGesture(0)).toBe(true);
    expect(isClickGesture(CLICK_MOVE_TOLERANCE_PX)).toBe(true);
    expect(isClickGesture(CLICK_MOVE_TOLERANCE_PX + 1)).toBe(false);
    expect(isClickGesture(undefined)).toBe(true);
  });

  it("enables hover only with a fine pointer that can hover", () => {
    const queries: string[] = [];
    const win = (matches: boolean) => ({
      matchMedia: (q: string) => {
        queries.push(q);
        return { matches };
      },
    });
    expect(supportsFineHover(win(true))).toBe(true);
    expect(supportsFineHover(win(false))).toBe(false);
    expect(queries).toContain(FINE_HOVER_QUERY);
    expect(FINE_HOVER_QUERY).toContain("pointer: fine");
    expect(FINE_HOVER_QUERY).toContain("hover: hover");
    expect(supportsFineHover({})).toBe(false);
    expect(
      supportsFineHover({
        matchMedia: () => {
          throw new Error("x");
        },
      }),
    ).toBe(false);
  });

  it("Esc clears the selection, other keys do not", () => {
    expect(isClearSelectionKey({ key: "Escape" })).toBe(true);
    expect(isClearSelectionKey({ key: "Esc" })).toBe(true);
    expect(isClearSelectionKey({ key: "Enter" })).toBe(false);
    expect(isClearSelectionKey({ key: "Escape", defaultPrevented: true })).toBe(false);
    expect(isClearSelectionKey(null)).toBe(false);
  });
});
