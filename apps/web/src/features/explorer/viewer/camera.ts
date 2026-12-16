/**
 * Camera presets, orbit limits and smooth preset transitions (F2).
 *
 * Pure functions with no Three.js and no DOM: the R3F camera rig (Scene.tsx) only
 * copies the poses computed here into the camera and the OrbitControls, so the whole
 * behaviour is testable in jsdom without WebGL (D7).
 *
 * Presets come from the IVF manifest `cameras` (typed structurally, like
 * capabilities.ts, so manifests from the static repository and from the API both fit).
 * Invalid presets are dropped instead of throwing.
 */
import { EXPLORER_MODES, type ExplorerMode } from "../store";

export type Vec3Tuple = [number, number, number];

/** Structural subset of `IvfCamera` (packages/ivf/src/types.ts). */
export interface CameraPresetSource {
  id: string;
  label?: Readonly<Record<string, string>>;
  mode?: string;
  position: readonly number[];
  target: readonly number[];
  fov?: number;
  minDistance?: number;
  maxDistance?: number;
}

export interface CameraPreset {
  id: string;
  /** Localized label (`en` mandatory in IVF); empty object for the built-in default. */
  label: Readonly<Record<string, string>>;
  mode: ExplorerMode | null;
  position: Vec3Tuple;
  target: Vec3Tuple;
  fov: number;
  minDistance: number;
  maxDistance: number;
}

export interface CameraPose {
  position: Vec3Tuple;
  target: Vec3Tuple;
  fov: number;
}

export const DEFAULT_FOV = 40;
/** Vertical FOV accepted from a package (degrees). */
export const FOV_RANGE = [15, 75] as const;
/** Absolute zoom limits (scene units ≈ m) — a package cannot go beyond them. */
export const DISTANCE_RANGE = [0.5, 50] as const;
/**
 * Polar angle limits for OrbitControls (rad from +Y). The maximum keeps the camera
 * slightly above the horizon of the target so it never goes under the floor.
 */
export const POLAR_ANGLE_LIMITS = { min: 0.15, max: Math.PI / 2 - 0.04 } as const;
/** Duration of a preset transition when motion is allowed. */
export const CAMERA_TRANSITION_MS = 900;
/** Camera near/far planes used by the viewer canvas. */
export const CAMERA_NEAR = 0.05;
export const CAMERA_FAR = 200;

/** Used when a package declares no valid camera. */
export const DEFAULT_CAMERA_PRESET: Readonly<CameraPreset> = Object.freeze({
  id: "default",
  label: Object.freeze({}),
  mode: null,
  position: [5, 2, 5] as Vec3Tuple,
  target: [0, 0.5, 0] as Vec3Tuple,
  fov: DEFAULT_FOV,
  minDistance: 2,
  maxDistance: 15,
});

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function toVec3(value: unknown): Vec3Tuple | null {
  if (!Array.isArray(value) || value.length !== 3 || !value.every(isFiniteNumber)) return null;
  return [value[0] as number, value[1] as number, value[2] as number];
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function distance(a: readonly number[], b: readonly number[]): number {
  return Math.hypot((a[0] ?? 0) - (b[0] ?? 0), (a[1] ?? 0) - (b[1] ?? 0), (a[2] ?? 0) - (b[2] ?? 0));
}

function isMode(value: unknown): value is ExplorerMode {
  return typeof value === "string" && (EXPLORER_MODES as readonly string[]).includes(value);
}

function sanitizeLabel(label: unknown): Readonly<Record<string, string>> {
  const out: Record<string, string> = {};
  if (!label || typeof label !== "object") return out;
  for (const [locale, text] of Object.entries(label)) {
    if (typeof text === "string" && text.length > 0) out[locale] = text;
  }
  return out;
}

/**
 * Normalizes one preset. Returns null when it cannot be used (non-finite vectors,
 * camera on the target, or a distance outside `DISTANCE_RANGE`).
 * Zoom limits: the declared ones when valid, otherwise derived from the preset
 * distance; always clamped to `DISTANCE_RANGE` and widened to include the preset.
 */
export function normalizeCameraPreset(source: CameraPresetSource | null | undefined): CameraPreset | null {
  if (!source || typeof source !== "object") return null;
  if (typeof source.id !== "string" || source.id.length === 0) return null;
  const position = toVec3(source.position);
  const target = toVec3(source.target);
  if (!position || !target) return null;

  const d = distance(position, target);
  if (d < DISTANCE_RANGE[0] || d > DISTANCE_RANGE[1]) return null;

  const [absMin, absMax] = DISTANCE_RANGE;
  let minDistance = isFiniteNumber(source.minDistance) ? clamp(source.minDistance, absMin, absMax) : NaN;
  let maxDistance = isFiniteNumber(source.maxDistance) ? clamp(source.maxDistance, absMin, absMax) : NaN;
  if (!Number.isFinite(minDistance)) minDistance = clamp(d * 0.4, absMin, absMax);
  if (!Number.isFinite(maxDistance)) maxDistance = clamp(d * 2.5, absMin, absMax);
  if (minDistance >= maxDistance) {
    minDistance = clamp(d * 0.4, absMin, absMax);
    maxDistance = clamp(d * 2.5, absMin, absMax);
  }
  minDistance = Math.min(minDistance, d);
  maxDistance = Math.max(maxDistance, d);

  const fov = isFiniteNumber(source.fov) ? clamp(source.fov, FOV_RANGE[0], FOV_RANGE[1]) : DEFAULT_FOV;

  return {
    id: source.id,
    label: sanitizeLabel(source.label),
    mode: isMode(source.mode) ? source.mode : null,
    position,
    target,
    fov,
    minDistance,
    maxDistance,
  };
}

/** Valid presets in manifest order; duplicate ids keep the first occurrence. */
export function normalizeCameraPresets(
  sources: ReadonlyArray<CameraPresetSource> | null | undefined,
): CameraPreset[] {
  if (!Array.isArray(sources)) return [];
  const seen = new Set<string>();
  const out: CameraPreset[] = [];
  for (const source of sources) {
    const preset = normalizeCameraPreset(source);
    if (!preset || seen.has(preset.id)) continue;
    seen.add(preset.id);
    out.push(preset);
  }
  return out;
}

/**
 * Preset to show: the explicit `cameraId` if declared, otherwise the first preset of
 * the current mode, otherwise the first preset, otherwise the built-in default.
 */
export function pickCameraPreset(
  presets: ReadonlyArray<CameraPreset>,
  selection: { cameraId?: string | null; mode?: ExplorerMode | null } = {},
): CameraPreset {
  const { cameraId, mode } = selection;
  if (cameraId) {
    const byId = presets.find((p) => p.id === cameraId);
    if (byId) return byId;
  }
  if (mode) {
    const byMode = presets.find((p) => p.mode === mode);
    if (byMode) return byMode;
  }
  return presets[0] ?? { ...DEFAULT_CAMERA_PRESET };
}

export interface OrbitLimits {
  minDistance: number;
  maxDistance: number;
  minPolarAngle: number;
  maxPolarAngle: number;
}

/** OrbitControls limits for a preset (zoom from the preset, polar angle fixed). */
export function orbitLimits(preset: Pick<CameraPreset, "minDistance" | "maxDistance">): OrbitLimits {
  return {
    minDistance: preset.minDistance,
    maxDistance: preset.maxDistance,
    minPolarAngle: POLAR_ANGLE_LIMITS.min,
    maxPolarAngle: POLAR_ANGLE_LIMITS.max,
  };
}

export function presetPose(preset: Pick<CameraPreset, "position" | "target" | "fov">): CameraPose {
  return { position: [...preset.position], target: [...preset.target], fov: preset.fov };
}

// ---------------------------------------------------------------------------
// Transitions
// ---------------------------------------------------------------------------

/** Smooth start and end, t in 0..1. */
export function easeInOutCubic(t: number): number {
  const x = clamp(Number.isFinite(t) ? t : 1, 0, 1);
  return x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Wraps an angle difference to (-π, π] so the azimuth takes the shortest arc. */
function shortestAngle(delta: number): number {
  const twoPi = Math.PI * 2;
  let d = delta % twoPi;
  if (d > Math.PI) d -= twoPi;
  if (d <= -Math.PI) d += twoPi;
  return d;
}

interface Spherical {
  radius: number;
  /** Polar angle from +Y. */
  phi: number;
  /** Azimuth around +Y, measured from +Z towards +X. */
  theta: number;
}

function toSpherical(offset: Vec3Tuple): Spherical {
  const radius = Math.hypot(offset[0], offset[1], offset[2]);
  if (radius === 0) return { radius: 0, phi: 0, theta: 0 };
  return {
    radius,
    phi: Math.acos(clamp(offset[1] / radius, -1, 1)),
    theta: Math.atan2(offset[0], offset[2]),
  };
}

function fromSpherical({ radius, phi, theta }: Spherical): Vec3Tuple {
  const s = Math.sin(phi) * radius;
  return [s * Math.sin(theta), Math.cos(phi) * radius, s * Math.cos(theta)];
}

export interface CameraTransition {
  from: CameraPose;
  to: CameraPose;
  durationMs: number;
}

export function createCameraTransition(
  from: CameraPose,
  to: CameraPose,
  options: { reducedMotion?: boolean | undefined; durationMs?: number | undefined } = {},
): CameraTransition {
  const requested = options.durationMs ?? CAMERA_TRANSITION_MS;
  const durationMs = options.reducedMotion || !isFiniteNumber(requested) || requested <= 0 ? 0 : requested;
  return {
    from: { position: [...from.position], target: [...from.target], fov: from.fov },
    to: { position: [...to.position], target: [...to.target], fov: to.fov },
    durationMs,
  };
}

/**
 * Pose of a transition after `elapsedMs`. The target moves in a straight line and
 * the camera orbits around it (spherical interpolation of the offset, shortest
 * azimuth), so the camera swings around the vehicle instead of cutting through it.
 */
export function sampleCameraTransition(
  transition: CameraTransition,
  elapsedMs: number,
): { pose: CameraPose; done: boolean } {
  const { from, to, durationMs } = transition;
  if (durationMs <= 0 || !(elapsedMs < durationMs)) {
    return { pose: { position: [...to.position], target: [...to.target], fov: to.fov }, done: true };
  }
  const t = easeInOutCubic(Math.max(0, elapsedMs) / durationMs);
  const target: Vec3Tuple = [
    lerp(from.target[0], to.target[0], t),
    lerp(from.target[1], to.target[1], t),
    lerp(from.target[2], to.target[2], t),
  ];
  const a = toSpherical([
    from.position[0] - from.target[0],
    from.position[1] - from.target[1],
    from.position[2] - from.target[2],
  ]);
  const b = toSpherical([
    to.position[0] - to.target[0],
    to.position[1] - to.target[1],
    to.position[2] - to.target[2],
  ]);
  const offset = fromSpherical({
    radius: lerp(a.radius, b.radius, t),
    phi: lerp(a.phi, b.phi, t),
    theta: a.theta + shortestAngle(b.theta - a.theta) * t,
  });
  return {
    pose: {
      position: [target[0] + offset[0], target[1] + offset[1], target[2] + offset[2]],
      target,
      fov: lerp(from.fov, to.fov, t),
    },
    done: false,
  };
}

/**
 * Small stateful driver used by the R3F camera rig: `start()` begins a transition
 * from the current pose, `step(now)` returns the pose to apply (or null when idle).
 * Time is injected, so it is deterministic in tests.
 */
export interface CameraRigController {
  start(from: CameraPose, to: CameraPose, now: number, options?: { reducedMotion?: boolean | undefined }): void;
  step(now: number): { pose: CameraPose; done: boolean } | null;
  readonly active: boolean;
  cancel(): void;
}

export function createCameraRigController(durationMs = CAMERA_TRANSITION_MS): CameraRigController {
  let current: { transition: CameraTransition; startedAt: number } | null = null;
  return {
    start(from, to, now, options = {}) {
      current = {
        transition: createCameraTransition(from, to, { durationMs, reducedMotion: options.reducedMotion }),
        startedAt: now,
      };
    },
    step(now) {
      if (!current) return null;
      const result = sampleCameraTransition(current.transition, now - current.startedAt);
      if (result.done) current = null;
      return result;
    },
    get active() {
      return current !== null;
    },
    cancel() {
      current = null;
    },
  };
}
