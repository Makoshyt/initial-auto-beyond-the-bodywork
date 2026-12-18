/**
 * Layout rules of the part panel (F4) — pure functions, no React.
 *
 * Desktop (lg and up): side panel over the viewer, never wider than 35% of the
 * viewport (`PANEL_MAX_VIEWPORT_FRACTION`).
 * Mobile: bottom sheet with two snap points (peek, full). Dragging the handle changes
 * its height; on release it snaps to the nearest point, and dragging it below
 * `SHEET_CLOSE_BELOW` closes the panel. Heights are fractions of the viewport height.
 */

/** Maximum share of the viewport width covered by the panel on desktop. */
export const PANEL_MAX_VIEWPORT_FRACTION = 0.35;

export type SheetSnap = "peek" | "full";

export const SHEET_SNAPS: Readonly<Record<SheetSnap, number>> = Object.freeze({ peek: 0.45, full: 0.9 });

/** Lowest height while dragging (the handle stays reachable). */
export const SHEET_MIN_FRACTION = 0.12;
/** Released below this height, the sheet closes. */
export const SHEET_CLOSE_BELOW = 0.25;
/** Fast flick (fraction of viewport per second) that decides the snap by direction. */
export const SHEET_FLICK_VELOCITY = 1.2;

export function clampSheetFraction(fraction: number): number {
  if (typeof fraction !== "number" || !Number.isFinite(fraction)) return SHEET_SNAPS.peek;
  return Math.min(SHEET_SNAPS.full, Math.max(SHEET_MIN_FRACTION, fraction));
}

/**
 * Height after dragging the handle by `deltaY` px (positive = finger moved down,
 * so the sheet shrinks). `viewportHeight` <= 0 keeps the start height.
 */
export function dragSheet(startFraction: number, deltaY: number, viewportHeight: number): number {
  if (!Number.isFinite(viewportHeight) || viewportHeight <= 0 || !Number.isFinite(deltaY)) {
    return clampSheetFraction(startFraction);
  }
  return clampSheetFraction(startFraction - deltaY / viewportHeight);
}

/**
 * Where the sheet goes on release. `velocity` is in viewport fractions per second,
 * positive when growing. Returns "closed" when it was pulled down far enough.
 */
export function settleSheet(fraction: number, velocity = 0): SheetSnap | "closed" {
  const f = Number.isFinite(fraction) ? fraction : SHEET_SNAPS.peek;
  const v = Number.isFinite(velocity) ? velocity : 0;
  if (v <= -SHEET_FLICK_VELOCITY) return f < SHEET_SNAPS.peek ? "closed" : "peek";
  if (v >= SHEET_FLICK_VELOCITY) return "full";
  if (f < SHEET_CLOSE_BELOW) return "closed";
  return Math.abs(f - SHEET_SNAPS.full) < Math.abs(f - SHEET_SNAPS.peek) ? "full" : "peek";
}
