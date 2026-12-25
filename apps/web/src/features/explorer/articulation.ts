/**
 * Exploded view and openings (F2) — pure math, no Three.js import.
 *
 * - Exploded view: a component moves from its rest position along its IVF
 *   `explodeOffset`, linearly with the explode factor (0 = assembled, 1 = exploded).
 *   Factor 0 always gives back the exact rest position (reversible).
 * - Openings (hood, doors…): the node rotates about the `open` hinge declared in the
 *   IVF (`pivot`, `axis`, `angleDeg`), scaled by the opening factor 0..1.
 * - Both combine: the hinge rotation is applied first (about the declared pivot), then
 *   the explode translation, so an opened door also moves out in the exploded view.
 *
 * Coordinates are the parent space of the component node. With the procedural model
 * (and the IVF convention for GLB packages) component nodes are direct children of
 * an untransformed root, so parent space = model space, where pivots are declared.
 */
import { type CapabilitySource, getCapabilities } from "./capabilities";
import { clamp01 } from "./store";

export type Vec3 = readonly [number, number, number];
export type HingeAxis = "x" | "y" | "z";

export interface HingeSpec {
  pivot: Vec3;
  axis: HingeAxis;
  angleDeg: number;
}

/** A component that can move: its node, explode offset and (optional) opening hinge. */
export interface ArticulatedPart {
  id: string;
  nodeName: string;
  /** Explode offset, [0, 0, 0] when the component does not explode. */
  explodeOffset: Vec3;
  /** `open` hinge, or null when the component does not open. */
  hinge: HingeSpec | null;
}

export interface PartPose {
  position: Vec3;
  /** Hinge axis and angle (radians) applied on top of the rest rotation; angle 0 = rest. */
  rotation: { axis: HingeAxis; angle: number };
}

/** Extra movement of a part relative to its rest transform (engine animation). */
export interface PartMotion {
  translation: Vec3;
  /** Rotation about the node origin (radians), in parent space. */
  axis: HingeAxis;
  angle: number;
}

/** Default speed of the opening animation (opening factor per second ≈ 0.6 s full travel). */
export const OPENING_RATE_PER_SECOND = 1.6;

/**
 * Speed of the explosion when a mode changes (factor per second): full travel takes about
 * as long as the camera transition (0.9 s). The slider itself is applied immediately.
 */
export const EXPLODE_RATE_PER_SECOND = 1.1;

/** Slider step of the exploded view (0..1). */
export const EXPLODE_STEP = 0.01;

const AXES: ReadonlySet<string> = new Set(["x", "y", "z"]);
const ZERO: Vec3 = [0, 0, 0];

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isFiniteVec3(value: unknown): value is Vec3 {
  return Array.isArray(value) && value.length === 3 && value.every(isFiniteNumber);
}

/**
 * Position of a component in the exploded view: `base + offset × factor`.
 * The factor is clamped to 0..1 (non-finite → 0); an invalid offset leaves the base
 * unchanged. Always returns a new tuple.
 */
export function computeExplodedPosition(base: Vec3, offset: Vec3 | readonly number[] | null | undefined, factor: number): Vec3 {
  const f = clamp01(factor);
  if (!isFiniteVec3(offset) || f === 0) return [base[0], base[1], base[2]];
  return [base[0] + offset[0] * f, base[1] + offset[1] * f, base[2] + offset[2] * f];
}

/** Rotates `point` about the line through `pivot` parallel to the given axis (right-handed). */
export function rotateAboutPivot(point: Vec3, pivot: Vec3, axis: HingeAxis, angle: number): Vec3 {
  if (!isFiniteNumber(angle) || angle === 0) return [point[0], point[1], point[2]];
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const dx = point[0] - pivot[0];
  const dy = point[1] - pivot[1];
  const dz = point[2] - pivot[2];
  switch (axis) {
    case "x":
      return [point[0], pivot[1] + dy * c - dz * s, pivot[2] + dy * s + dz * c];
    case "y":
      return [pivot[0] + dx * c + dz * s, point[1], pivot[2] - dx * s + dz * c];
    case "z":
      return [pivot[0] + dx * c - dy * s, pivot[1] + dx * s + dy * c, point[2]];
    default:
      return [point[0], point[1], point[2]];
  }
}

/** Hinge angle in radians for an opening factor (clamped 0..1). */
export function hingeAngle(hinge: HingeSpec | null | undefined, opening: number): number {
  if (!hinge) return 0;
  const angle = ((hinge.angleDeg * Math.PI) / 180) * clamp01(opening);
  return angle === 0 ? 0 : angle; // normalise -0
}

/** Pose of a part for the given explode and opening factors. */
export function computePartPose(part: ArticulatedPart, rest: Vec3, explode: number, opening: number): PartPose {
  const angle = hingeAngle(part.hinge, opening);
  const hinged = part.hinge ? rotateAboutPivot(rest, part.hinge.pivot, part.hinge.axis, angle) : rest;
  return {
    position: computeExplodedPosition(hinged, part.explodeOffset, explode),
    rotation: { axis: part.hinge?.axis ?? "y", angle },
  };
}

export interface ArticulationSource {
  systems?: CapabilitySource["systems"];
  components?: ReadonlyArray<NonNullable<CapabilitySource["components"]>[number] & { nodeName?: string }>;
}

function readHinge(component: NonNullable<CapabilitySource["components"]>[number]): HingeSpec | null {
  for (const interaction of component.interactions ?? []) {
    if (!interaction || interaction.type !== "open") continue;
    const hinge = interaction.hinge;
    if (
      hinge &&
      isFiniteVec3(hinge.pivot) &&
      typeof hinge.axis === "string" &&
      AXES.has(hinge.axis) &&
      isFiniteNumber(hinge.angleDeg) &&
      hinge.angleDeg !== 0
    ) {
      return { pivot: [...hinge.pivot] as unknown as Vec3, axis: hinge.axis as HingeAxis, angleDeg: hinge.angleDeg };
    }
  }
  return null;
}

/**
 * Parts that move, derived from the package: components with a non-zero explode
 * offset and/or a valid `open` hinge (same rules as `getCapabilities`), each with a
 * `nodeName`. Components that do neither are left out (they never move).
 */
export function buildArticulatedParts(source: ArticulationSource | null | undefined): ArticulatedPart[] {
  if (!source || typeof source !== "object" || !Array.isArray(source.components)) return [];
  const caps = getCapabilities(source);
  const explodable = new Set(caps.explodableIds);
  const openable = new Set(caps.openableIds);
  const parts: ArticulatedPart[] = [];
  const seen = new Set<string>();
  for (const component of source.components) {
    if (!component || typeof component.id !== "string" || seen.has(component.id)) continue;
    if (typeof component.nodeName !== "string" || component.nodeName.length === 0) continue;
    const explodes = explodable.has(component.id);
    const opens = openable.has(component.id);
    if (!explodes && !opens) continue;
    seen.add(component.id);
    parts.push({
      id: component.id,
      nodeName: component.nodeName,
      explodeOffset: explodes && isFiniteVec3(component.explodeOffset) ? [...component.explodeOffset] as unknown as Vec3 : ZERO,
      hinge: opens ? readHinge(component) : null,
    });
  }
  return parts;
}

/** Moves `current` towards `target` by at most `rate × dt` (rate Infinity snaps). */
export function approach(current: number, target: number, dtSeconds: number, ratePerSecond: number): number {
  const to = clamp01(target);
  const from = clamp01(current);
  if (!(ratePerSecond > 0) || ratePerSecond === Infinity) return to;
  const dt = isFiniteNumber(dtSeconds) && dtSeconds > 0 ? Math.min(dtSeconds, 0.1) : 0;
  const maxStep = ratePerSecond * dt;
  if (Math.abs(to - from) <= maxStep) return to;
  return from + Math.sign(to - from) * maxStep;
}

export interface OpeningsStep {
  values: Record<string, number>;
  /** True when every value reached its target. */
  done: boolean;
  /** True when at least one value changed in this step. */
  changed: boolean;
}

/**
 * Advances the displayed opening factors towards the targets (store values) for the
 * given ids. Missing targets mean closed (0). Under reduced motion pass `Infinity`.
 */
export function stepOpenings(
  current: Readonly<Record<string, number>>,
  targets: Readonly<Record<string, number>>,
  ids: readonly string[],
  dtSeconds: number,
  ratePerSecond: number = OPENING_RATE_PER_SECOND,
): OpeningsStep {
  const values: Record<string, number> = {};
  let done = true;
  let changed = false;
  for (const id of ids) {
    const from = current[id] ?? 0;
    const to = clamp01(targets[id] ?? 0);
    const next = approach(from, to, dtSeconds, ratePerSecond);
    values[id] = next;
    if (next !== from) changed = true;
    if (next !== to) done = false;
  }
  return { values, done, changed };
}

/** Whether every id is fully open (an empty list is never "open"). */
export function allOpen(openings: Readonly<Record<string, number>>, ids: readonly string[]): boolean {
  return ids.length > 0 && ids.every((id) => (openings[id] ?? 0) >= 1);
}

/** Targets after toggling a group (hood, doors): all fully open → close all, else open all. */
export function toggledGroupOpenings(openings: Readonly<Record<string, number>>, ids: readonly string[]): Record<string, number> {
  const target = allOpen(openings, ids) ? 0 : 1;
  return Object.fromEntries(ids.map((id) => [id, target]));
}
