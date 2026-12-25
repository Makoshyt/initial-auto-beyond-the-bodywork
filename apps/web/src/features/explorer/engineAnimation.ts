/**
 * Educational four-stroke animation (F5): which package parts move and how, plus the
 * playback state. No Three.js: the scene (viewer/Scene.tsx) copies the motions to nodes.
 *
 * EDUCATIONAL ANIMATION, NOT A PHYSICAL SIMULATION (see engineKinematics.ts).
 *
 * Conventions:
 * - the model at rest is the mechanism at crank angle 0 (first cylinder of the firing
 *   order at TDC, start of intake). Motions are relative to that pose, so angle 0 is
 *   exactly the rest transform;
 * - IVF 0.1 has no "role" field: parts are recognised among the animation `targets` by
 *   component id (`piston-<n>`, `rod-<n>`, `crankshaft`, `camshaft…`), like hood and doors.
 */
import { create } from "zustand";
import type { ArticulatedPart, ArticulationSource, PartMotion, Vec3 } from "./articulation";
import { getCapabilities } from "./capabilities";
import {
  CYCLE_ANGLE,
  type EngineAxis,
  type EngineParams,
  type EngineParamsSource,
  getEngineParams,
  getEngineState,
  normalizeCycleAngle,
} from "./engineKinematics";

export type EnginePartRole = "piston" | "rod" | "crankshaft" | "camshaft";

export interface EnginePart {
  id: string;
  nodeName: string;
  role: EnginePartRole;
  /** Cylinder number (1-based) of pistons and rods; null for the shafts. */
  cylinder: number | null;
}

export interface EngineAnimation {
  params: EngineParams;
  parts: readonly EnginePart[];
  /** Moving parts the package allows isolating ("show moving parts"). */
  isolatableIds: readonly string[];
}

export type EngineAnimationDeclaration = {
  id: string;
  type: string;
  targets?: readonly string[];
} & NonNullable<EngineParamsSource["animations"]>[number];

export interface EngineAnimationSource extends ArticulationSource {
  animations?: ReadonlyArray<EngineAnimationDeclaration>;
}

function roleOf(id: string, cylinders: number): Pick<EnginePart, "role" | "cylinder"> | null {
  const tokens = id.toLowerCase().split("-");
  if (tokens.includes("camshaft")) return { role: "camshaft", cylinder: null };
  if (tokens.includes("crankshaft")) return { role: "crankshaft", cylinder: null };
  const role = tokens.includes("piston") ? "piston" : tokens.includes("rod") ? "rod" : null;
  const cylinder = Number(tokens[tokens.length - 1]);
  if (!role || !Number.isInteger(cylinder) || cylinder < 1 || cylinder > cylinders) return null;
  return { role, cylinder };
}

/**
 * The playable four-stroke animation of a package, or `null` when it declares none, its
 * parameters are unusable or no target is a recognised moving part.
 */
export function getEngineAnimation(source: EngineAnimationSource | null | undefined): EngineAnimation | null {
  const caps = getCapabilities(source);
  const playable = caps.animations.find((animation) => animation.type === "four-stroke-cycle");
  const declared = source?.animations?.find((animation) => animation?.id === playable?.id);
  if (!playable || !declared) return null;
  const params = getEngineParams({ animations: [declared] });
  if (!params) return null;

  const parts: EnginePart[] = [];
  for (const id of playable.targets) {
    const nodeName = source?.components?.find((component) => component?.id === id)?.nodeName;
    const role = roleOf(id, params.cylinders);
    if (nodeName && role) parts.push({ id, nodeName, ...role });
  }
  if (parts.length === 0) return null;
  const isolatable = new Set(caps.isolatableIds);
  return { params, parts, isolatableIds: parts.map((p) => p.id).filter((id) => isolatable.has(id)) };
}

/** Adds the engine parts that neither explode nor open to the parts the scene can move. */
export function withEngineParts(
  parts: readonly ArticulatedPart[],
  animation: EngineAnimation | null,
): readonly ArticulatedPart[] {
  const known = new Set(parts.map((part) => part.id));
  const missing = (animation?.parts ?? []).filter((part) => !known.has(part.id));
  if (missing.length === 0) return parts;
  return [
    ...parts,
    ...missing.map(({ id, nodeName }): ArticulatedPart => ({ id, nodeName, explodeOffset: [0, 0, 0], hinge: null })),
  ];
}

/**
 * Maps the mechanism plane (lateral, up) to scene axes; (lateral, up, crank axis) is
 * right-handed. Up is +Y, or +Z when the crankshaft itself is vertical.
 */
function planeToScene(axis: EngineAxis, lateral: number, up: number): Vec3 {
  if (axis === "x") return [0, up, -lateral];
  if (axis === "y") return [-lateral, 0, up];
  return [lateral, up, 0];
}

/** Motion of every moving part (by component id) at crank angle `theta`, relative to rest. */
export function computeEngineMotions(theta: number, { params, parts }: EngineAnimation): Map<string, PartMotion> {
  const { axis } = params;
  const now = getEngineState(theta, params);
  const rest = getEngineState(0, params);
  const motions = new Map<string, PartMotion>();
  for (const { id, role, cylinder } of parts) {
    if (role === "crankshaft" || role === "camshaft") {
      const angle = role === "crankshaft" ? now.crankRotation : now.camRotation;
      motions.set(id, { translation: [0, 0, 0], axis, angle });
      continue;
    }
    const to = now.cylinders[(cylinder ?? 0) - 1];
    const from = rest.cylinders[(cylinder ?? 0) - 1];
    if (!to || !from) continue;
    motions.set(
      id,
      role === "piston"
        ? { translation: planeToScene(axis, 0, to.pinY - from.pinY), axis, angle: 0 }
        : {
            translation: planeToScene(axis, to.crankpin[0] - from.crankpin[0], to.crankpin[1] - from.crankpin[1]),
            axis,
            angle: to.rodAngle - from.rodAngle,
          },
    );
  }
  return motions;
}

// ---------------------------------------------------------------------------
// Playback
// ---------------------------------------------------------------------------

export const PLAYBACK_SPEEDS = [0.25, 0.5, 0.75, 1] as const;
export type PlaybackSpeed = (typeof PLAYBACK_SPEEDS)[number];
export const DEFAULT_PLAYBACK_SPEED: PlaybackSpeed = 0.5;

/** Step-by-step increment: 45° of crankshaft, four steps per stroke. */
export const STEP_ANGLE = Math.PI / 4;

/** Longest frame taken into account, so a stalled tab does not make the engine jump. */
const MAX_FRAME_SECONDS = 0.1;

export interface EnginePlaybackState {
  /** Crank angle in [0, 4π). */
  angle: number;
  playing: boolean;
  speed: PlaybackSpeed;
  /** Goes to the start of the cycle, playing or paused (reduced motion). */
  start: (autoplay: boolean) => void;
  stop: () => void;
  setPlaying: (playing: boolean) => void;
  setSpeed: (speed: number) => void;
  /** Pauses and moves to the next (1) or previous (-1) multiple of `STEP_ANGLE`. */
  step: (direction: 1 | -1) => void;
  /** Advances by one rendered frame; does nothing while paused. */
  advance: (deltaSeconds: number, cycleSeconds: number) => void;
}

/** Separate from the explorer store: the angle changes on every animated frame. */
export const useEnginePlaybackStore = create<EnginePlaybackState>()((set, get) => ({
  angle: 0,
  playing: false,
  speed: DEFAULT_PLAYBACK_SPEED,
  start: (autoplay) => set({ angle: 0, playing: autoplay }),
  stop: () => set({ angle: 0, playing: false }),
  setPlaying: (playing) => set({ playing }),
  setSpeed: (speed) => {
    const known = PLAYBACK_SPEEDS.find((s) => s === speed);
    if (known !== undefined) set({ speed: known });
  },
  step: (direction) => {
    const position = get().angle / STEP_ANGLE;
    const index = direction > 0 ? Math.floor(position + 1e-6) + 1 : Math.ceil(position - 1e-6) - 1;
    set({ playing: false, angle: normalizeCycleAngle(index * STEP_ANGLE) });
  },
  advance: (deltaSeconds, cycleSeconds) => {
    const { playing, angle, speed } = get();
    if (!playing || !(deltaSeconds > 0) || !(cycleSeconds > 0)) return;
    const seconds = Math.min(deltaSeconds, MAX_FRAME_SECONDS);
    set({ angle: normalizeCycleAngle(angle + (CYCLE_ANGLE * seconds * speed) / cycleSeconds) });
  },
}));
