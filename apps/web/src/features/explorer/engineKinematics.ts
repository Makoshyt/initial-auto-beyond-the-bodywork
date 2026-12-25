/**
 * Four-stroke engine kinematics (F5): pure functions, no Three.js and no DOM.
 *
 * EDUCATIONAL ANIMATION, NOT A PHYSICAL SIMULATION. There is no combustion, load,
 * friction or measured timing. The geometry parameters come from the
 * `four-stroke-cycle` animation of the IVF manifest and are demonstrative proportions
 * in scene units, never technical specifications of a real engine.
 *
 * Conventions (all angles in radians):
 * - the crank angle θ is measured from top dead centre (TDC). θ = 0 is the start of the
 *   intake stroke of the first cylinder in the firing order;
 * - a cycle spans two crank turns (4π = 720°): intake 0–180°, compression 180–360°,
 *   power 360–540°, exhaust 540–720°;
 * - cylinders are evenly spaced: each one lags the previous one in the firing order by
 *   720° / cylinders (180° for an inline-4). Uneven-firing and V layouts are not modelled;
 * - the camshafts turn at half the crankshaft speed.
 */

/** One full four-stroke cycle: 720° of crankshaft rotation. */
export const CYCLE_ANGLE = 4 * Math.PI;

/** Strokes in the order they happen in a cylinder. */
export const STROKES = ["intake", "compression", "power", "exhaust"] as const;
export type Stroke = (typeof STROKES)[number];

/** Used when the manifest omits `cycleSeconds` (demonstrative pace, not an engine speed). */
export const DEFAULT_CYCLE_SECONDS = 2;

/** Absorbs floating-point noise at stroke boundaries (rad). */
const ANGLE_EPSILON = 1e-9;

export type EngineAxis = "x" | "y" | "z";

export interface EngineParams {
  cylinders: number;
  /** Cylinder numbers (1-based), each exactly once. */
  firingOrder: readonly number[];
  /** Crank radius r, in scene units. */
  crankRadius: number;
  /** Connecting rod length l, in scene units. */
  rodLength: number;
  /** Duration of one 720° cycle at normal playback speed. */
  cycleSeconds: number;
  /** Crankshaft axis; the slider-crank poses lie in the plane perpendicular to it. */
  axis: EngineAxis;
  /** Always true: these are educational proportions, not verified engine data. */
  demonstrative: true;
}

/** Minimal structural view of an IVF manifest needed by this module. */
export interface EngineParamsSource {
  animations?:
    | ReadonlyArray<{
        type: string;
        params?:
          | {
              cylinders?: number;
              firingOrder?: readonly number[];
              crankRadius?: number;
              rodLength?: number;
              cycleSeconds?: number;
              axis?: string;
            }
          | undefined;
      }>
    | undefined;
}

function isPositive(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

function isFiringOrder(order: unknown, cylinders: number): order is number[] {
  return (
    Array.isArray(order) &&
    order.length === cylinders &&
    new Set(order).size === cylinders &&
    order.every((c) => Number.isInteger(c) && c >= 1 && c <= cylinders)
  );
}

/**
 * Reads the parameters of the first `four-stroke-cycle` animation. Returns `null` when
 * the package declares none or its parameters cannot describe a working mechanism (for
 * example a rod not longer than the crank radius): the animation is then unavailable.
 */
export function getEngineParams(manifest: EngineParamsSource | null | undefined): EngineParams | null {
  const animations = manifest?.animations;
  if (!Array.isArray(animations)) return null;
  const params = (animations as NonNullable<EngineParamsSource["animations"]>).find(
    (animation) => animation?.type === "four-stroke-cycle",
  )?.params;
  if (!params) return null;

  const { cylinders, firingOrder, crankRadius, rodLength, cycleSeconds, axis } = params;
  if (!isPositive(cylinders) || !Number.isInteger(cylinders)) return null;
  if (!isFiringOrder(firingOrder, cylinders)) return null;
  if (!isPositive(crankRadius) || !isPositive(rodLength) || rodLength <= crankRadius) return null;

  return {
    cylinders,
    firingOrder: [...firingOrder],
    crankRadius,
    rodLength,
    cycleSeconds: isPositive(cycleSeconds) ? cycleSeconds : DEFAULT_CYCLE_SECONDS,
    axis: axis === "x" || axis === "y" ? axis : "z",
    demonstrative: true,
  };
}

export interface CrankSliderPose {
  /** Wrist-pin height above the crank axis. */
  pinY: number;
  /** Crankpin position (x, y) relative to the crank axis. */
  crankpin: readonly [number, number];
  /** Rod rotation about Z (rad) so its local +Y points from crankpin to wrist pin. */
  rodAngle: number;
  /** Crankshaft node rotation about Z (rad) for this crank angle. */
  crankRotationZ: number;
}

/**
 * Slider-crank pose. `theta` is the crankpin angle measured from top dead centre (+Y);
 * the crankpin sits at (r·sinθ, r·cosθ) and the wrist pin at
 * x(θ) = r·cosθ + √(l² − r²·sin²θ) above the crank axis.
 */
export function crankSliderPose(theta: number, crankRadius: number, rodLength: number): CrankSliderPose {
  if (![theta, crankRadius, rodLength].every(Number.isFinite) || crankRadius <= 0 || rodLength <= crankRadius) {
    throw new RangeError("crankSliderPose requires finite theta and 0 < crankRadius < rodLength");
  }
  const sx = crankRadius * Math.sin(theta);
  const cy = crankRadius * Math.cos(theta);
  return {
    pinY: cy + Math.sqrt(rodLength * rodLength - sx * sx),
    crankpin: [sx, cy],
    rodAngle: Math.asin(sx / rodLength),
    crankRotationZ: -theta,
  };
}

/** Piston (wrist-pin) position x(θ) = r·cosθ + √(l² − r²·sin²θ), from the crank axis. */
export function pistonPosition(theta: number, crankRadius: number, rodLength: number): number {
  return crankSliderPose(theta, crankRadius, rodLength).pinY;
}

/** Wraps any finite angle into [0, 4π). */
export function normalizeCycleAngle(angle: number): number {
  if (!Number.isFinite(angle)) throw new RangeError("The crank angle must be finite");
  const wrapped = ((angle % CYCLE_ANGLE) + CYCLE_ANGLE) % CYCLE_ANGLE;
  return CYCLE_ANGLE - wrapped < ANGLE_EPSILON ? 0 : wrapped;
}

/**
 * Position of a cylinder (1-based) in its own cycle, in [0, 4π), when the crankshaft is
 * at `theta`. The cylinder at index k of the firing order lags by k · 720° / cylinders.
 */
export function cylinderCycleAngle(theta: number, cylinder: number, firingOrder: readonly number[]): number {
  const index = firingOrder.indexOf(cylinder);
  if (index < 0) throw new RangeError(`Cylinder ${cylinder} is not in the firing order`);
  return normalizeCycleAngle(theta - (index * CYCLE_ANGLE) / firingOrder.length);
}

/** Stroke at a cylinder's cycle angle and how far it has progressed (0..1). */
export function strokeAt(cycleAngle: number): { stroke: Stroke; progress: number } {
  const halfTurns = normalizeCycleAngle(cycleAngle) / Math.PI;
  const index = Math.min(Math.floor(halfTurns + ANGLE_EPSILON), STROKES.length - 1);
  return { stroke: STROKES[index]!, progress: Math.max(0, halfTurns - index) };
}

export type ValveKind = "intake" | "exhaust";

/**
 * Normalised valve lift (0 = closed, 1 = fully open) at a cylinder's cycle angle.
 *
 * APPROXIMATION: the cam is a raised sine, sin²(π·p) = (1 − cos 2πp) / 2, where p is the
 * progress of the valve's own stroke. The valve opens and closes exactly at the dead
 * centres, with no overlap, advance or delay. Real cam profiles and timing differ.
 */
export function valveLift(cycleAngle: number, valve: ValveKind): number {
  const { stroke, progress } = strokeAt(cycleAngle);
  return stroke === valve ? Math.sin(Math.PI * progress) ** 2 : 0;
}

export interface CylinderState extends Omit<CrankSliderPose, "crankRotationZ"> {
  /** Cylinder number (1-based). */
  cylinder: number;
  /** Position in this cylinder's own cycle, in [0, 4π). */
  cycleAngle: number;
  stroke: Stroke;
  /** Progress of the current stroke (0..1). */
  strokeProgress: number;
  /** Normalised lifts (0..1); see `valveLift` for the approximation. */
  intakeLift: number;
  exhaustLift: number;
}

export interface EngineState {
  /** Crank angle wrapped into [0, 4π). */
  crankAngle: number;
  /** Signed rotation about the crank axis (rad). */
  crankRotation: number;
  /** Signed rotation of both camshafts (rad): half the crankshaft rotation. */
  camRotation: number;
  /** One entry per cylinder, ordered by cylinder number. */
  cylinders: CylinderState[];
}

/** Complete mechanism state at crank angle `theta` (any finite angle, in radians). */
export function getEngineState(theta: number, params: EngineParams): EngineState {
  const crankAngle = normalizeCycleAngle(theta);
  const cylinders = Array.from({ length: params.cylinders }, (_, i): CylinderState => {
    const cylinder = i + 1;
    const cycleAngle = cylinderCycleAngle(crankAngle, cylinder, params.firingOrder);
    const { pinY, crankpin, rodAngle } = crankSliderPose(cycleAngle, params.crankRadius, params.rodLength);
    const { stroke, progress } = strokeAt(cycleAngle);
    return {
      cylinder,
      cycleAngle,
      stroke,
      strokeProgress: progress,
      pinY,
      crankpin,
      rodAngle,
      intakeLift: valveLift(cycleAngle, "intake"),
      exhaustLift: valveLift(cycleAngle, "exhaust"),
    };
  });
  return { crankAngle, crankRotation: -crankAngle, camRotation: -crankAngle / 2, cylinders };
}
