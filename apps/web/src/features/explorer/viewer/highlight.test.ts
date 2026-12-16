import { Color, type Mesh, type MeshStandardMaterial } from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import manifest from "../../../../../../packages/ivf-examples/ae86-demo/vehicle.ivf.json";
import { palette } from "../../../design/tokens";
import { buildAe86Demo } from "../procedural/ae86Demo";
import { buildNodeIndex, type ComponentVisual } from "../selection";
import {
  createHighlightController,
  DIMMED_OPACITY,
  HIGHLIGHT_COLOR,
  HOVERED_EMISSIVE_INTENSITY,
  SELECTED_EMISSIVE_INTENSITY,
} from "./highlight";

const index = buildNodeIndex(manifest.components);
const cleanups: Array<() => void> = [];
afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
});

function setup() {
  const model = buildAe86Demo();
  const controller = createHighlightController(model.root, index);
  cleanups.push(() => {
    controller.dispose();
    model.dispose();
  });
  return { model, controller };
}

const visuals = (entries: Array<[string, ComponentVisual]>) => new Map(entries);
const mat = (mesh: Mesh | undefined) => mesh?.material as MeshStandardMaterial;

describe("highlight controller", () => {
  it("collects the meshes of every declared component", () => {
    const { controller } = setup();
    expect([...controller.meshesById.keys()].sort()).toEqual(manifest.components.map((c) => c.id).sort());
    expect(controller.meshesById.get("body-shell")?.length).toBeGreaterThan(1);
  });

  it("uses a subtle performance-red emissive for selection and a fainter one for hover", () => {
    const { model, controller } = setup();
    expect(HIGHLIGHT_COLOR).toBe(palette.signal);
    controller.apply(visuals([["piston-1", "selected"], ["piston-2", "hovered"]]));

    const selected = mat(controller.meshesById.get("piston-1")?.[0]);
    const hovered = mat(controller.meshesById.get("piston-2")?.[0]);
    expect(selected.emissive.getHex()).toBe(new Color(palette.signal).getHex());
    expect(selected.emissiveIntensity).toBe(SELECTED_EMISSIVE_INTENSITY);
    expect(hovered.emissiveIntensity).toBe(HOVERED_EMISSIVE_INTENSITY);
    expect(HOVERED_EMISSIVE_INTENSITY).toBeLessThan(SELECTED_EMISSIVE_INTENSITY);
    expect(SELECTED_EMISSIVE_INTENSITY).toBeLessThanOrEqual(0.6);

    // Shared materials are never mutated: other pistons keep the original.
    const other = mat(controller.meshesById.get("piston-3")?.[0]);
    expect(other).toBe(model.materials.engineSteel);
    expect(model.materials.engineSteel.emissive.getHex()).toBe(0x000000);
  });

  it("dims non-isolated parts with a translucent variant and hides hidden ones", () => {
    const { model, controller } = setup();
    controller.apply(visuals([["crankshaft", "normal"], ["engine-block", "dimmed"], ["body-shell", "hidden"]]));
    const dimmed = mat(controller.meshesById.get("engine-block")?.[0]);
    expect(dimmed.transparent).toBe(true);
    expect(dimmed.opacity).toBe(DIMMED_OPACITY);
    expect(dimmed.depthWrite).toBe(false);
    expect(model.materials.engineAlloy.transparent).toBe(false);
    expect(model.root.getObjectByName("Body_Shell")?.visible).toBe(false);
    expect(model.root.getObjectByName("Engine_Crankshaft")?.visible).toBe(true);
  });

  it("is reversible: applying normal restores originals and visibility", () => {
    const { model, controller } = setup();
    controller.apply(visuals([["hood", "selected"], ["body-shell", "hidden"]]));
    controller.apply(new Map());
    expect(mat(controller.meshesById.get("hood")?.[0])).toBe(model.materials.paint);
    expect(model.root.getObjectByName("Body_Shell")?.visible).toBe(true);
  });

  it("caches variants per material and disposes them, restoring originals", () => {
    const { model, controller } = setup();
    controller.apply(visuals([["rod-1", "selected"], ["rod-2", "selected"]]));
    const a = mat(controller.meshesById.get("rod-1")?.[0]);
    const b = mat(controller.meshesById.get("rod-2")?.[0]);
    expect(a).toBe(b);
    const spy = vi.spyOn(a, "dispose");
    controller.apply(visuals([["body-shell", "hidden"]]));
    controller.dispose();
    expect(spy).toHaveBeenCalledTimes(1);
    expect(mat(controller.meshesById.get("rod-1")?.[0])).toBe(model.materials.engineSteel);
    expect(model.root.getObjectByName("Body_Shell")?.visible).toBe(true);
    // Idempotent, and apply after dispose is a no-op.
    controller.dispose();
    controller.apply(visuals([["rod-1", "selected"]]));
    expect(mat(controller.meshesById.get("rod-1")?.[0])).toBe(model.materials.engineSteel);
  });
});
