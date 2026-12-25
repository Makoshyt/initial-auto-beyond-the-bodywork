/**
 * Package capabilities (F2/F3): which explorer modes and actions an IVF package
 * actually supports. Pure functions, no Three.js — the toolbar and the scene use
 * the result to show only what the package declares (never invented features).
 *
 * The input is typed structurally (a subset of `IvfManifest` from packages/ivf) so
 * that a manifest coming from the static repository or from the HTTP API both fit,
 * and so that a partial/malformed object degrades to "nothing supported" instead of
 * throwing.
 */
import { EXPLORER_MODES, type ExplorerMode } from "./store";

/** Every capability the UI can ask about. */
export type CapabilityKey =
  | "exterior"
  | "engine"
  | "transmission"
  | "suspension"
  | "brakes"
  | "exploded"
  | "openHood"
  | "openDoors"
  | "hideBody"
  | "animations";

export const CAPABILITY_KEYS: readonly CapabilityKey[] = [
  "exterior",
  "engine",
  "transmission",
  "suspension",
  "brakes",
  "exploded",
  "openHood",
  "openDoors",
  "hideBody",
  "animations",
];

/** Animation types the explorer knows how to play (mirrors `IvfAnimationType`). */
export const SUPPORTED_ANIMATION_TYPES = ["four-stroke-cycle", "crank-rotation", "hinge"] as const;
export type SupportedAnimationType = (typeof SUPPORTED_ANIMATION_TYPES)[number];

/** Minimal structural view of an IVF manifest needed to derive capabilities. */
export interface CapabilitySource {
  systems?: ReadonlyArray<{ id: string; kind: string }>;
  components?: ReadonlyArray<{
    id: string;
    system: string;
    explodeOffset?: readonly number[];
    interactions?: ReadonlyArray<{
      type: string;
      hinge?: { pivot?: readonly number[]; axis?: string; angleDeg?: number };
    }>;
  }>;
  animations?: ReadonlyArray<{ id: string; type: string; targets?: readonly string[] }>;
}

export interface AnimationCapability {
  id: string;
  type: SupportedAnimationType;
  targets: string[];
}

export interface ExplorerCapabilities {
  /** Supported modes, in toolbar order (`EXPLORER_MODES`). */
  modes: ExplorerMode[];
  /** Components of the system behind each system-driven mode (absent when it has none). */
  modeComponentIds: Partial<Record<ExplorerMode, string[]>>;
  /** Boolean view of every capability key. */
  supports: Record<CapabilityKey, boolean>;
  /** Hood components with a valid `open` hinge. */
  hoodIds: string[];
  /** Door components with a valid `open` hinge. */
  doorIds: string[];
  /** Every component with a valid `open` hinge (hood, doors and any other opening). */
  openableIds: string[];
  /** Body-system components the package allows hiding (`hide` interaction). */
  bodyIds: string[];
  /** Components with a non-zero explode offset. */
  explodableIds: string[];
  selectableIds: string[];
  isolatableIds: string[];
  /** Playable animations (known type, every target declared). */
  animations: AnimationCapability[];
}

/** Modes driven by the presence of components in a system of the same kind. */
const SYSTEM_MODES: ReadonlyArray<[ExplorerMode, string]> = [
  ["exterior", "body"],
  ["engine", "engine"],
  ["transmission", "transmission"],
  ["suspension", "suspension"],
  ["brakes", "brakes"],
];

const AXES = new Set(["x", "y", "z"]);

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.length > 0;
}

function asArray<T>(value: ReadonlyArray<T> | undefined | null): ReadonlyArray<T> {
  return Array.isArray(value) ? value : [];
}

function isFiniteVec3(value: unknown): value is [number, number, number] {
  return (
    Array.isArray(value) &&
    value.length === 3 &&
    value.every((n) => typeof n === "number" && Number.isFinite(n))
  );
}

function hasValidHinge(hinge: { pivot?: readonly number[]; axis?: string; angleDeg?: number } | undefined): boolean {
  if (!hinge) return false;
  return (
    isFiniteVec3(hinge.pivot) &&
    typeof hinge.axis === "string" &&
    AXES.has(hinge.axis) &&
    typeof hinge.angleDeg === "number" &&
    Number.isFinite(hinge.angleDeg) &&
    hinge.angleDeg !== 0
  );
}

/**
 * IVF 0.1 has no "role" field for openings, so hood and doors are recognised by
 * the component id convention used in the spec (`hood`/`bonnet`, `door-*`).
 * Other openable components still appear in `openableIds`.
 */
function idTokens(id: string): string[] {
  return id.toLowerCase().split("-");
}
function isHoodId(id: string): boolean {
  return idTokens(id).some((t) => t === "hood" || t === "bonnet");
}
function isDoorId(id: string): boolean {
  return idTokens(id).some((t) => t === "door");
}

function isSupportedAnimationType(type: unknown): type is SupportedAnimationType {
  return typeof type === "string" && (SUPPORTED_ANIMATION_TYPES as readonly string[]).includes(type);
}

/** Capabilities of a package that declares nothing (also used for invalid input). */
export function emptyCapabilities(): ExplorerCapabilities {
  return {
    modes: [],
    modeComponentIds: {},
    supports: Object.fromEntries(CAPABILITY_KEYS.map((k) => [k, false])) as Record<CapabilityKey, boolean>,
    hoodIds: [],
    doorIds: [],
    openableIds: [],
    bodyIds: [],
    explodableIds: [],
    selectableIds: [],
    isolatableIds: [],
    animations: [],
  };
}

/**
 * Derives the supported modes and actions from the components, systems,
 * interactions and animations declared by a (validated) IVF manifest.
 */
export function getCapabilities(manifest: CapabilitySource | null | undefined): ExplorerCapabilities {
  const caps = emptyCapabilities();
  if (!manifest || typeof manifest !== "object") return caps;

  const systemKind = new Map<string, string>();
  for (const system of asArray(manifest.systems)) {
    if (system && isNonEmptyString(system.id) && isNonEmptyString(system.kind)) {
      systemKind.set(system.id, system.kind);
    }
  }

  const idsByKind = new Map<string, string[]>();
  const componentIds = new Set<string>();

  for (const component of asArray(manifest.components)) {
    if (!component || !isNonEmptyString(component.id) || componentIds.has(component.id)) continue;
    const kind = systemKind.get(component.system);
    // A component pointing to an undeclared system is ignored entirely.
    if (kind === undefined) continue;
    const id = component.id;
    componentIds.add(id);
    idsByKind.set(kind, [...(idsByKind.get(kind) ?? []), id]);

    const offset = component.explodeOffset;
    if (isFiniteVec3(offset) && offset.some((n) => n !== 0)) caps.explodableIds.push(id);

    const types = new Set<string>();
    let openable = false;
    for (const interaction of asArray(component.interactions)) {
      if (!interaction || typeof interaction.type !== "string") continue;
      types.add(interaction.type);
      if (interaction.type === "open" && hasValidHinge(interaction.hinge)) openable = true;
    }

    if (types.has("select")) caps.selectableIds.push(id);
    if (types.has("isolate")) caps.isolatableIds.push(id);
    if (kind === "body" && types.has("hide")) caps.bodyIds.push(id);
    if (openable) {
      caps.openableIds.push(id);
      if (isHoodId(id)) caps.hoodIds.push(id);
      else if (isDoorId(id)) caps.doorIds.push(id);
    }
  }

  const seenAnimations = new Set<string>();
  for (const animation of asArray(manifest.animations)) {
    if (!animation || !isNonEmptyString(animation.id) || seenAnimations.has(animation.id)) continue;
    if (!isSupportedAnimationType(animation.type)) continue;
    const targets = asArray(animation.targets);
    if (targets.length === 0 || !targets.every((t) => isNonEmptyString(t) && componentIds.has(t))) continue;
    seenAnimations.add(animation.id);
    caps.animations.push({ id: animation.id, type: animation.type, targets: [...new Set(targets)] });
  }

  const s = caps.supports;
  for (const [mode, kind] of SYSTEM_MODES) {
    const ids = idsByKind.get(kind);
    s[mode as CapabilityKey] = ids !== undefined;
    if (ids) caps.modeComponentIds[mode] = ids;
  }
  s.exploded = caps.explodableIds.length > 0;
  s.openHood = caps.hoodIds.length > 0;
  s.openDoors = caps.doorIds.length > 0;
  s.hideBody = caps.bodyIds.length > 0;
  s.animations = caps.animations.length > 0;

  caps.modes = EXPLORER_MODES.filter((mode) => s[mode]);
  return caps;
}

/** Convenience check for the UI (`null` capabilities support nothing). */
export function hasCapability(caps: ExplorerCapabilities | null | undefined, key: CapabilityKey): boolean {
  return Boolean(caps?.supports[key]);
}
