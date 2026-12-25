import { describe, expect, it } from "vitest";
import manifest from "../../../../../packages/ivf-examples/ae86-demo/vehicle.ivf.json";
import { type CapabilitySource, getCapabilities } from "./capabilities";
import { getHomeView, getLeadSystemIds, getModeFocus, getModeView } from "./modes";
import { computeVisuals } from "./selection";
import { DEFAULT_EXPLORER_STATE, type ExplorerMode } from "./store";

const caps = getCapabilities(manifest);
const engineIds = manifest.components.filter((c) => c.system === "engine").map((c) => c.id);

/** The example package plus one component of another system. */
function withSystem(kind: string): CapabilitySource {
  return {
    ...manifest,
    systems: [...manifest.systems, { id: `${kind}-system`, kind }],
    components: [
      ...manifest.components,
      { id: `${kind}-part`, system: `${kind}-system`, interactions: [{ type: "select" }] },
    ],
  };
}

describe("getModeView", () => {
  it("Exterior is the initial explorer state, whatever was selected", () => {
    expect(getModeView("exterior", caps, "crankshaft")).toEqual(DEFAULT_EXPLORER_STATE);
  });

  it("Engine hides the body and uses the camera preset of the mode", () => {
    expect(getModeView("engine", caps)).toEqual({ ...DEFAULT_EXPLORER_STATE, mode: "engine", bodyVisible: false });
  });

  it("Exploded starts fully exploded, without the shell covering the parts", () => {
    expect(getModeView("exploded", caps)).toEqual({
      ...DEFAULT_EXPLORER_STATE,
      mode: "exploded",
      bodyVisible: false,
      explode: 1,
    });
  });

  it("Exploded keeps the body when only body parts explode", () => {
    const bodyOnly = getCapabilities({
      ...manifest,
      components: manifest.components.filter((c) => c.system === "body"),
    });
    expect(getModeView("exploded", bodyOnly)).toMatchObject({ bodyVisible: true, explode: 1 });
  });

  it("does not hide a body the package does not allow hiding", () => {
    const fixed = getCapabilities({
      ...manifest,
      components: manifest.components.map((c) => ({
        ...c,
        interactions: c.interactions.filter((i) => i.type !== "hide"),
      })),
    });
    expect(getModeView("engine", fixed).bodyVisible).toBe(true);
  });

  it("keeps the selection only when the part is still shown", () => {
    expect(getModeView("engine", caps, "crankshaft").selectedId).toBe("crankshaft");
    expect(getModeView("engine", caps, "hood").selectedId).toBeNull();
    expect(getModeView("engine", caps, "wheel-front-left").selectedId).toBeNull();
    expect(getModeView("exploded", caps, "wheel-front-left").selectedId).toBe("wheel-front-left");
    expect(getModeView("exploded", caps, "hood").selectedId).toBeNull();
  });

  it("the home view is the first supported mode, or the default without modes", () => {
    expect(getHomeView(caps)).toEqual(DEFAULT_EXPLORER_STATE);
    expect(getHomeView(getCapabilities(null))).toEqual(DEFAULT_EXPLORER_STATE);
    const engineOnly = getCapabilities({
      ...manifest,
      components: manifest.components.filter((c) => c.system === "engine"),
    });
    expect(getHomeView(engineOnly).mode).toBe("engine");
  });
});

describe("mode focus", () => {
  it("Exterior and Exploded focus on nothing; Engine on the engine components", () => {
    expect(getModeFocus("exterior", caps)).toBeNull();
    expect(getModeFocus("exploded", caps)).toBeNull();
    expect(getModeFocus(null, caps)).toBeNull();
    expect([...(getModeFocus("engine", caps) ?? [])]).toEqual(engineIds);
  });

  it.each(["transmission", "suspension", "brakes"] as ExplorerMode[])(
    "%s is enabled, focused and listed first once the package declares a component",
    (mode) => {
      expect(caps.modes).not.toContain(mode);
      expect(getModeFocus(mode, caps)).toBeNull();
      const source = withSystem(mode);
      const extended = getCapabilities(source);
      expect(extended.modes).toContain(mode);
      expect(getModeFocus(mode, extended)).toEqual(new Set([`${mode}-part`]));
      expect(getModeView(mode, extended).bodyVisible).toBe(false);
      expect(getLeadSystemIds(mode, extended, source.components)).toEqual(new Set([`${mode}-system`]));
    },
  );

  it("dims the other parts; selection stands out and isolation takes over", () => {
    const focusIds = getModeFocus("engine", caps);
    const ids = ["crankshaft", "piston-1", "wheel-front-left", "exhaust-manifold"];
    const base = { selectedId: null, isolatedIds: [] as string[], bodyVisible: false };
    const visuals = (state: typeof base | { selectedId: string }) =>
      Object.fromEntries(computeVisuals({ ...base, ...state }, ids, { focusIds, hoveredId: "exhaust-manifold" }));
    expect(visuals(base)).toEqual({
      crankshaft: "normal",
      "piston-1": "normal",
      "wheel-front-left": "dimmed",
      "exhaust-manifold": "dimmed",
    });
    expect(visuals({ selectedId: "wheel-front-left" })["wheel-front-left"]).toBe("selected");
    expect(visuals({ ...base, isolatedIds: ["wheel-front-left"] })).toMatchObject({
      crankshaft: "dimmed",
      "wheel-front-left": "normal",
    });
  });

  it("lists first the systems the mode is about", () => {
    expect([...getLeadSystemIds("exterior", caps, manifest.components)]).toEqual([]);
    expect([...getLeadSystemIds("engine", caps, manifest.components)]).toEqual(["engine"]);
    expect([...getLeadSystemIds("exploded", caps, manifest.components)]).toEqual(["wheels", "engine", "exhaust"]);
  });
});
