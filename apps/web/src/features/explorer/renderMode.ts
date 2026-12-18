/**
 * Choice between the 3D viewer and the non-WebGL fallback (F9), as pure functions.
 *
 * Priority: no WebGL support > WebGL context failure > user-selected "Lite mode".
 * The Lite mode preference is the only thing persisted (localStorage, as allowed by the
 * product premises: no cookies, no tracking). Storage access may throw (privacy modes,
 * sandboxed iframes), so every access is guarded and falls back to "off".
 */

export type FallbackReason = "unsupported" | "context-lost" | "lite";

export type ExplorerView = { kind: "viewer" } | { kind: "fallback"; reason: FallbackReason };

export interface ExplorerViewInput {
  /** Result of detectWebGL(). */
  webgl: boolean;
  /** The WebGL context of the viewer was lost (or could not be created). */
  contextLost: boolean;
  /** The user chose Lite mode. */
  lite: boolean;
}

export function chooseExplorerView({ webgl, contextLost, lite }: ExplorerViewInput): ExplorerView {
  if (!webgl) return { kind: "fallback", reason: "unsupported" };
  if (contextLost) return { kind: "fallback", reason: "context-lost" };
  if (lite) return { kind: "fallback", reason: "lite" };
  return { kind: "viewer" };
}

export const LITE_MODE_STORAGE_KEY = "initial-auto.liteMode";

type ReadableStorage = Pick<Storage, "getItem">;
type WritableStorage = Pick<Storage, "setItem" | "removeItem">;

function defaultStorage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

/** Reads the Lite mode preference; anything other than the stored "1" means off. */
export function readLitePreference(storage: ReadableStorage | null = defaultStorage()): boolean {
  try {
    return storage?.getItem(LITE_MODE_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

/** Persists the Lite mode preference (removes the key when off). Never throws. */
export function writeLitePreference(enabled: boolean, storage: WritableStorage | null = defaultStorage()): void {
  try {
    if (enabled) storage?.setItem(LITE_MODE_STORAGE_KEY, "1");
    else storage?.removeItem(LITE_MODE_STORAGE_KEY);
  } catch {
    /* storage unavailable or full: the preference simply is not remembered */
  }
}
