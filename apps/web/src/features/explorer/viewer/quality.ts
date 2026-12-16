/**
 * Adaptive render quality (F13) and motion preference — pure helpers, no Three.js.
 *
 * The canvas uses a device-pixel-ratio range of [1, 2]. drei's PerformanceMonitor
 * reports a `factor` in 0..1 (lower when frames are slow); it is mapped linearly
 * onto [1, min(deviceDpr, 2)] and quantized so small oscillations do not resize the
 * drawing buffer on every report.
 */

export const DPR_RANGE = [1, 2] as const;
/** DPR changes are quantized to this step. */
export const DPR_STEP = 0.25;
/** Initial PerformanceMonitor factor (middle quality until it measures). */
export const INITIAL_QUALITY_FACTOR = 0.5;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Highest DPR worth rendering on this device (never above 2, never below 1). */
export function maxDprFor(deviceDpr: number | undefined): number {
  const d = typeof deviceDpr === "number" && Number.isFinite(deviceDpr) ? deviceDpr : 1;
  return clamp(d, DPR_RANGE[0], DPR_RANGE[1]);
}

/** Maps a PerformanceMonitor factor (0..1) to a DPR in [1, maxDpr], quantized. */
export function dprForFactor(factor: number, deviceDpr: number | undefined): number {
  const f = Number.isFinite(factor) ? clamp(factor, 0, 1) : INITIAL_QUALITY_FACTOR;
  const max = maxDprFor(deviceDpr);
  const raw = DPR_RANGE[0] + (max - DPR_RANGE[0]) * f;
  const quantized = Math.round(raw / DPR_STEP) * DPR_STEP;
  return clamp(quantized, DPR_RANGE[0], max);
}

export const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

interface MatchMediaLike {
  matchMedia?: (query: string) => { matches: boolean } | undefined;
}

/** True when the user asks for reduced motion; false when it cannot be detected. */
export function prefersReducedMotion(win: MatchMediaLike | undefined = globalThis as MatchMediaLike): boolean {
  try {
    return typeof win?.matchMedia === "function" && Boolean(win.matchMedia(REDUCED_MOTION_QUERY)?.matches);
  } catch {
    return false;
  }
}
