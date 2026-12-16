/**
 * Applies the visual state of each IVF component (selection.ts) to a Three.js model.
 *
 * The procedural model shares one material per surface role between many parts, so
 * a shared material is NEVER mutated. Each mesh keeps its original material, and a
 * highlighted/dimmed mesh is temporarily given a variant cloned from that original:
 * - selected: subtle performance-red emissive (`palette.signal`);
 * - hovered: an even fainter red emissive (only reached on fine-pointer devices);
 * - dimmed: translucent (isolation keeps context without competing with the parts).
 * Variants are cached per (original material, visual) and disposed with the controller.
 *
 * No WebGL needed: works on plain Three.js objects (tested in jsdom).
 */
import { Color, type Material, Mesh, MeshStandardMaterial, type Object3D } from "three";
import { palette } from "../../../design/tokens";
import { type ComponentVisual, componentIdFromObject } from "../selection";

export const HIGHLIGHT_COLOR = palette.signal;
export const SELECTED_EMISSIVE_INTENSITY = 0.45;
export const HOVERED_EMISSIVE_INTENSITY = 0.2;
export const DIMMED_OPACITY = 0.12;

type VariantKind = "selected" | "hovered" | "dimmed";

export interface HighlightController {
  /** Meshes owned by each component id. */
  readonly meshesById: ReadonlyMap<string, readonly Mesh[]>;
  /** Applies the given visuals; components absent from the map are rendered normally. */
  apply(visuals: ReadonlyMap<string, ComponentVisual>): void;
  /** Restores every original material/visibility and disposes the variants (idempotent). */
  dispose(): void;
}

function makeVariant(original: Material, kind: VariantKind): Material {
  const variant = original.clone();
  variant.name = `${original.name || "material"}.${kind}`;
  if (kind === "dimmed") {
    variant.transparent = true;
    variant.opacity = DIMMED_OPACITY;
    variant.depthWrite = false;
    return variant;
  }
  if (variant instanceof MeshStandardMaterial) {
    variant.emissive = new Color(HIGHLIGHT_COLOR);
    variant.emissiveIntensity = kind === "selected" ? SELECTED_EMISSIVE_INTENSITY : HOVERED_EMISSIVE_INTENSITY;
  }
  return variant;
}

/**
 * Collects the meshes of each component under `root` (via `index`: nodeName → id) and
 * returns a controller that swaps materials/visibility according to the visuals.
 */
export function createHighlightController(root: Object3D, index: ReadonlyMap<string, string>): HighlightController {
  const meshesById = new Map<string, Mesh[]>();
  const originals = new Map<Mesh, Material | Material[]>();
  const nodesById = new Map<string, Set<Object3D>>();

  root.traverse((object) => {
    if (!(object instanceof Mesh)) return;
    const id = componentIdFromObject(object, index);
    if (id === null) return;
    const list = meshesById.get(id) ?? [];
    list.push(object);
    meshesById.set(id, list);
    originals.set(object, object.material as Material | Material[]);
    // The component node is the ancestor carrying the nodeName.
    let node: Object3D | null = object;
    while (node && componentIdFromObject(node.parent, index) === id) node = node.parent;
    if (node) {
      const nodes = nodesById.get(id) ?? new Set<Object3D>();
      nodes.add(node);
      nodesById.set(id, nodes);
    }
  });

  const variants = new Map<Material, Map<VariantKind, Material>>();
  const variantOf = (original: Material, kind: VariantKind): Material => {
    let byKind = variants.get(original);
    if (!byKind) {
      byKind = new Map();
      variants.set(original, byKind);
    }
    let variant = byKind.get(kind);
    if (!variant) {
      variant = makeVariant(original, kind);
      byKind.set(kind, variant);
    }
    return variant;
  };

  let disposed = false;

  const apply = (visuals: ReadonlyMap<string, ComponentVisual>) => {
    if (disposed) return;
    for (const [id, meshes] of meshesById) {
      const visual = visuals.get(id) ?? "normal";
      for (const node of nodesById.get(id) ?? []) node.visible = visual !== "hidden";
      for (const mesh of meshes) {
        const original = originals.get(mesh);
        if (!original) continue;
        if (visual === "normal" || visual === "hidden") {
          mesh.material = original;
          continue;
        }
        mesh.material = Array.isArray(original)
          ? original.map((m) => variantOf(m, visual))
          : variantOf(original, visual);
      }
    }
  };

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    for (const [mesh, original] of originals) mesh.material = original;
    for (const nodes of nodesById.values()) for (const node of nodes) node.visible = true;
    for (const byKind of variants.values()) for (const variant of byKind.values()) variant.dispose();
    variants.clear();
  };

  return { meshesById, apply, dispose };
}
