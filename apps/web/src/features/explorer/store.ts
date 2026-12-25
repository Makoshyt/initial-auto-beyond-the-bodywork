/**
 * Explorer state (F2/F3): pure state + actions, no Three.js.
 *
 * The 3D scene reads this store and maps it to transforms; the store itself only
 * knows ids declared by the IVF package (component ids, camera ids) and normalized
 * factors in 0..1. Which modes/openings are *available* is decided by the caller
 * from the package — the store never invents features.
 */
import { create } from "zustand";
import { createStore, type StoreApi } from "zustand/vanilla";

/** Mirrors `IvfCameraMode` (packages/ivf/src/types.ts). */
export type ExplorerMode = "exterior" | "engine" | "exploded" | "transmission" | "suspension" | "brakes";

export const EXPLORER_MODES: readonly ExplorerMode[] = [
  "exterior",
  "engine",
  "exploded",
  "transmission",
  "suspension",
  "brakes",
];

export interface ExplorerSnapshot {
  mode: ExplorerMode;
  /** Selected component id, or null. */
  selectedId: string | null;
  /** Isolated component ids; empty means nothing isolated (everything visible). */
  isolatedIds: string[];
  /** Whether the body shell is visible. */
  bodyVisible: boolean;
  /** Opening factor (0 = closed, 1 = fully open) by component id (hood, doors…). */
  openings: Record<string, number>;
  /** Exploded-view factor, 0 = assembled, 1 = fully exploded. */
  explode: number;
  /** Current camera preset id, or null for the free/default camera. */
  cameraId: string | null;
}

export interface ExplorerActions {
  /** Changes only the mode; use `applyView(getModeView(…))` (modes.ts) to enter one. */
  setMode: (mode: ExplorerMode) => void;
  /** Replaces the whole state at once (sanitized like the initial state). */
  applyView: (view: ExplorerSnapshot) => void;
  select: (id: string | null) => void;
  /** Isolate the given ids (replaces the current isolation). Empty list clears it. */
  isolate: (ids: readonly string[]) => void;
  toggleIsolated: (id: string) => void;
  clearIsolation: () => void;
  setBodyVisible: (visible: boolean) => void;
  toggleBody: () => void;
  setOpening: (id: string, value: number) => void;
  /** Fully opens a closed/partially open part, or closes a fully open one. */
  toggleOpening: (id: string) => void;
  setExplode: (value: number) => void;
  setCamera: (id: string | null) => void;
  /** Restores every field to the initial state of this store. */
  reset: () => void;
}

export type ExplorerState = ExplorerSnapshot & ExplorerActions;

export const DEFAULT_EXPLORER_STATE: Readonly<ExplorerSnapshot> = Object.freeze({
  mode: "exterior",
  selectedId: null,
  isolatedIds: [],
  bodyVisible: true,
  openings: {},
  explode: 0,
  cameraId: null,
});

/** Clamps to 0..1; non-finite values become 0. */
export function clamp01(value: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

function isValidId(id: unknown): id is string {
  return typeof id === "string" && id.length > 0;
}

function isMode(mode: unknown): mode is ExplorerMode {
  return typeof mode === "string" && (EXPLORER_MODES as readonly string[]).includes(mode);
}

function sanitizeOpenings(openings: Record<string, number> | undefined): Record<string, number> {
  const out: Record<string, number> = {};
  if (!openings) return out;
  for (const [id, value] of Object.entries(openings)) {
    if (isValidId(id)) out[id] = clamp01(value);
  }
  return out;
}

/** Builds a fresh, independent snapshot (no shared arrays/objects). */
function buildInitial(overrides: Partial<ExplorerSnapshot> = {}): ExplorerSnapshot {
  const base = { ...DEFAULT_EXPLORER_STATE, ...overrides };
  return {
    mode: isMode(base.mode) ? base.mode : DEFAULT_EXPLORER_STATE.mode,
    selectedId: isValidId(base.selectedId) ? base.selectedId : null,
    isolatedIds: [...new Set((base.isolatedIds ?? []).filter(isValidId))],
    bodyVisible: base.bodyVisible !== false,
    openings: sanitizeOpenings(base.openings),
    explode: clamp01(base.explode),
    cameraId: isValidId(base.cameraId) ? base.cameraId : null,
  };
}

type SetState = StoreApi<ExplorerState>["setState"];
type GetState = StoreApi<ExplorerState>["getState"];

function explorerInitializer(overrides?: Partial<ExplorerSnapshot>) {
  // Snapshot the initial values once so reset() is stable even if the caller
  // mutates the overrides object later.
  const initial = buildInitial(overrides);

  return (set: SetState, get: GetState): ExplorerState => ({
    ...buildInitial(initial),

    setMode: (mode) => {
      if (isMode(mode)) set({ mode });
    },
    applyView: (view) => set(buildInitial(view)),
    select: (id) => set({ selectedId: isValidId(id) ? id : null }),
    isolate: (ids) => set({ isolatedIds: [...new Set(ids.filter(isValidId))] }),
    toggleIsolated: (id) => {
      if (!isValidId(id)) return;
      const current = get().isolatedIds;
      set({
        isolatedIds: current.includes(id) ? current.filter((x) => x !== id) : [...current, id],
      });
    },
    clearIsolation: () => set({ isolatedIds: [] }),
    setBodyVisible: (visible) => set({ bodyVisible: Boolean(visible) }),
    toggleBody: () => set({ bodyVisible: !get().bodyVisible }),
    setOpening: (id, value) => {
      if (!isValidId(id)) return;
      set({ openings: { ...get().openings, [id]: clamp01(value) } });
    },
    toggleOpening: (id) => {
      if (!isValidId(id)) return;
      const current = get().openings[id] ?? 0;
      set({ openings: { ...get().openings, [id]: current >= 1 ? 0 : 1 } });
    },
    setExplode: (value) => set({ explode: clamp01(value) }),
    setCamera: (id) => set({ cameraId: isValidId(id) ? id : null }),
    reset: () => set(buildInitial(initial)),
  });
}

/** Creates an independent vanilla store (tests, multiple viewers). */
export function createExplorerStore(overrides?: Partial<ExplorerSnapshot>): StoreApi<ExplorerState> {
  return createStore<ExplorerState>()(explorerInitializer(overrides));
}

/** Default React hook bound to the app-wide explorer store. */
export const useExplorerStore = create<ExplorerState>()(explorerInitializer());

/** Current opening factor of a component (0 when never opened). */
export function selectOpening(state: ExplorerSnapshot, id: string): number {
  return state.openings[id] ?? 0;
}

/** Whether a component is visible given isolation and body visibility. */
export function isComponentVisible(
  state: ExplorerSnapshot,
  id: string,
  options: { isBody?: boolean } = {},
): boolean {
  if (options.isBody && !state.bodyVisible) return false;
  if (state.isolatedIds.length > 0) return state.isolatedIds.includes(id);
  return true;
}
