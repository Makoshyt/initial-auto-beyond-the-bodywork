/**
 * What each exploration mode shows (F3) — pure rules, no Three.js import.
 *
 * - Exterior: the assembled car, exactly the initial explorer state.
 * - System modes (Engine, Transmission, Suspension, Brakes): the body is hidden when the
 *   package allows it and every part outside the system is dimmed. They need no code of
 *   their own per package: `getCapabilities` enables them when components exist.
 * - Exploded: fully exploded. The body is hidden when other parts explode too, because the
 *   shell would cover them.
 *
 * The camera is not decided here: `cameraId: null` makes the viewer use the preset the
 * package declares for the mode (viewer/camera.ts).
 */
import type { CapabilitySource, ExplorerCapabilities } from "./capabilities";
import { DEFAULT_EXPLORER_STATE, type ExplorerMode, type ExplorerSnapshot } from "./store";

/** Components a system mode is about, or null when the mode puts none in focus. */
export function getModeFocus(
  mode: ExplorerMode | null | undefined,
  caps: ExplorerCapabilities,
): ReadonlySet<string> | null {
  if (!mode || mode === "exterior" || mode === "exploded") return null;
  const ids = caps.modeComponentIds[mode];
  return ids && ids.length > 0 ? new Set(ids) : null;
}

/** Explodable parts that are not hidden together with the body. */
function explodableInside(caps: ExplorerCapabilities): string[] {
  return caps.explodableIds.filter((id) => !caps.bodyIds.includes(id));
}

/**
 * Complete explorer state when a mode is entered. Nothing leaks from the previous mode
 * (explosion, openings, isolation, camera); the selection stays only if its part is still
 * shown by the new mode. The user can change everything afterwards.
 */
export function getModeView(
  mode: ExplorerMode,
  caps: ExplorerCapabilities,
  selectedId: string | null = null,
): ExplorerSnapshot {
  const focus = getModeFocus(mode, caps);
  const exploded = mode === "exploded";
  const hidesBody = caps.supports.hideBody && (focus !== null || (exploded && explodableInside(caps).length > 0));
  const shown =
    selectedId !== null &&
    mode !== "exterior" &&
    (focus ? focus.has(selectedId) : !hidesBody || !caps.bodyIds.includes(selectedId));
  return {
    ...DEFAULT_EXPLORER_STATE,
    mode,
    selectedId: shown ? selectedId : null,
    isolatedIds: [],
    openings: {},
    bodyVisible: !hidesBody,
    explode: exploded ? 1 : 0,
  };
}

/** View a package opens with and "Restore" returns to: its first supported mode. */
export function getHomeView(caps: ExplorerCapabilities): ExplorerSnapshot {
  return getModeView(caps.modes[0] ?? DEFAULT_EXPLORER_STATE.mode, caps);
}

/** Systems the component list shows first in a mode: the focus, or the exploded parts. */
export function getLeadSystemIds(
  mode: ExplorerMode,
  caps: ExplorerCapabilities,
  components: CapabilitySource["components"],
): ReadonlySet<string> {
  const lead = getModeFocus(mode, caps) ?? new Set(mode === "exploded" ? explodableInside(caps) : []);
  return new Set((components ?? []).filter((c) => lead.has(c.id)).map((c) => c.system));
}
