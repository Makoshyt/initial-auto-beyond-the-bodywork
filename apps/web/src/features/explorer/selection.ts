/**
 * Selection, highlight and isolation rules (F2) — pure functions, no Three.js import.
 *
 * - Picking: a ray hit (mesh) is mapped to the IVF component that owns it by walking
 *   up the object hierarchy until a node whose `userData.ivfNodeName` (or `name`) is a
 *   declared `nodeName`. Only components the package declares as selectable are
 *   returned; hidden objects and parts dimmed by the isolation are skipped, so a
 *   click goes "through" them to the isolated parts.
 * - Visual state of each component: hidden, dimmed (isolation), selected, hovered or
 *   normal. The scene only copies this state into materials (viewer/highlight.ts).
 * - Hover only exists on devices with a fine pointer that can hover (mouse/trackpad).
 * - Esc clears the selection.
 */
import type { ExplorerSnapshot } from "./store";

/** Minimal structural view of a scene object (Three.js `Object3D` fits). */
export interface PickableObject {
  name?: string;
  visible?: boolean;
  userData?: Record<string, unknown>;
  parent?: PickableObject | null;
}

/** Minimal structural view of a ray intersection (Three.js `Intersection` fits). */
export interface PickHit {
  object: PickableObject;
  distance?: number;
}

/** Component fields needed to map scene nodes to components. */
export interface SelectableComponentSource {
  id: string;
  nodeName: string;
}

/** Maximum pointer travel (px) between press and release still treated as a click/tap. */
export const CLICK_MOVE_TOLERANCE_PX = 6;

/** Devices whose primary pointer is precise and can hover (mouse, trackpad, stylus). */
export const FINE_HOVER_QUERY = "(hover: hover) and (pointer: fine)";

export type ComponentVisual = "normal" | "hovered" | "selected" | "dimmed" | "hidden";

/** How non-isolated parts are shown while an isolation is active. */
export type IsolationStyle = "dim" | "hide";

/** Builds `nodeName → component id` (first declaration wins, invalid entries ignored). */
export function buildNodeIndex(
  components: ReadonlyArray<SelectableComponentSource> | null | undefined,
): Map<string, string> {
  const index = new Map<string, string>();
  if (!Array.isArray(components)) return index;
  for (const component of components) {
    if (!component || typeof component.id !== "string" || component.id.length === 0) continue;
    if (typeof component.nodeName !== "string" || component.nodeName.length === 0) continue;
    if (!index.has(component.nodeName)) index.set(component.nodeName, component.id);
  }
  return index;
}

/** Maximum hierarchy depth walked when resolving a hit (guards against cycles). */
const MAX_DEPTH = 64;

/** IVF component id owning a scene object, or null when it belongs to no component. */
export function componentIdFromObject(
  object: PickableObject | null | undefined,
  index: ReadonlyMap<string, string>,
): string | null {
  let current: PickableObject | null | undefined = object;
  for (let depth = 0; current && depth < MAX_DEPTH; depth++) {
    const tagged = current.userData?.ivfNodeName;
    if (typeof tagged === "string" && index.has(tagged)) return index.get(tagged) ?? null;
    if (typeof current.name === "string" && index.has(current.name)) return index.get(current.name) ?? null;
    current = current.parent;
  }
  return null;
}

/** True when the object and all its ancestors are visible. */
export function isObjectVisible(object: PickableObject | null | undefined): boolean {
  let current: PickableObject | null | undefined = object;
  for (let depth = 0; current && depth < MAX_DEPTH; depth++) {
    if (current.visible === false) return false;
    current = current.parent;
  }
  return true;
}

/**
 * First pickable component along the ray. `hits` must be sorted by distance (as
 * returned by Three.js / R3F). `isPickable` decides per component id (selectable and
 * not hidden/dimmed).
 */
export function pickComponent(
  hits: ReadonlyArray<PickHit> | null | undefined,
  index: ReadonlyMap<string, string>,
  isPickable: (id: string) => boolean = () => true,
): string | null {
  if (!Array.isArray(hits)) return null;
  for (const hit of hits) {
    if (!hit || !isObjectVisible(hit.object)) continue;
    const id = componentIdFromObject(hit.object, index);
    if (id !== null && isPickable(id)) return id;
  }
  return null;
}

/** Whether a press/release pair is a click or tap (not an orbit drag). */
export function isClickGesture(delta: number | null | undefined): boolean {
  if (typeof delta !== "number" || !Number.isFinite(delta)) return true;
  return Math.abs(delta) <= CLICK_MOVE_TOLERANCE_PX;
}

export interface VisualContext {
  /** Component hovered by a fine pointer (null when none / no hover support). */
  hoveredId?: string | null;
  /** Body components (hidden when the store says the body is not visible). */
  bodyIds?: ReadonlySet<string> | readonly string[];
  isolationStyle?: IsolationStyle;
  /**
   * Parts the current mode is about (modes.ts); the others are dimmed. An isolation takes
   * over, and a selected part is never dimmed by the focus.
   */
  focusIds?: ReadonlySet<string> | null;
}

function hasId(collection: ReadonlySet<string> | readonly string[] | undefined, id: string): boolean {
  if (!collection) return false;
  return collection instanceof Set ? collection.has(id) : (collection as readonly string[]).includes(id);
}

/** Visual state of one component given the explorer state. */
export function componentVisual(
  state: Pick<ExplorerSnapshot, "selectedId" | "isolatedIds" | "bodyVisible">,
  id: string,
  context: VisualContext = {},
): ComponentVisual {
  if (!state.bodyVisible && hasId(context.bodyIds, id)) return "hidden";
  const isolating = state.isolatedIds.length > 0;
  if (isolating && !state.isolatedIds.includes(id)) {
    return context.isolationStyle === "hide" ? "hidden" : "dimmed";
  }
  if (state.selectedId === id) return "selected";
  if (!isolating && context.focusIds && !context.focusIds.has(id)) return "dimmed";
  if (context.hoveredId != null && context.hoveredId === id) return "hovered";
  return "normal";
}

/** Visual state of every component id. */
export function computeVisuals(
  state: Pick<ExplorerSnapshot, "selectedId" | "isolatedIds" | "bodyVisible">,
  ids: Iterable<string>,
  context: VisualContext = {},
): Map<string, ComponentVisual> {
  const visuals = new Map<string, ComponentVisual>();
  for (const id of ids) visuals.set(id, componentVisual(state, id, context));
  return visuals;
}

/** Hidden and dimmed parts cannot be picked (clicks pass through them). */
export function isVisualPickable(visual: ComponentVisual | undefined): boolean {
  return visual !== undefined && visual !== "hidden" && visual !== "dimmed";
}

interface MatchMediaLike {
  matchMedia?: (query: string) => { matches: boolean } | undefined;
}

/** True only on devices with a precise pointer that can hover; false when unknown. */
export function supportsFineHover(win: MatchMediaLike | undefined = globalThis as MatchMediaLike): boolean {
  try {
    return typeof win?.matchMedia === "function" && Boolean(win.matchMedia(FINE_HOVER_QUERY)?.matches);
  } catch {
    return false;
  }
}

/** Whether a keyboard event should clear the selection. */
export function isClearSelectionKey(event: { key?: string; defaultPrevented?: boolean } | null | undefined): boolean {
  if (!event || event.defaultPrevented) return false;
  return event.key === "Escape" || event.key === "Esc";
}
