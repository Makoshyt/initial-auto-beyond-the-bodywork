/**
 * Explorer 3D viewer (F2, F13). Default export so it can be loaded with React.lazy
 * (LazyViewer.tsx): three.js, React Three Fiber and drei live only in this chunk.
 *
 * - Canvas with `frameloop="demand"`: frames are rendered only when something changes
 *   (camera transition, OrbitControls interaction, model load, engine animation playing).
 * - In Engine mode, packages with a four-stroke animation show the "educational
 *   animation" notice over the canvas for as long as the animation is active.
 * - System modes (Engine, Transmission…) dim the parts of the other systems (modes.ts).
 * - Adaptive DPR in [1, 2] driven by drei's PerformanceMonitor (see quality.ts).
 * - Camera presets come from the IVF manifest; the active one follows `cameraId`
 *   and `mode` (explorer store by default) with a smooth transition, instant under
 *   `prefers-reduced-motion`.
 * - The demonstration-geometry notice is a DOM overlay, always visible.
 * - WebGL context loss shows an alert with a "reload viewer" button (remounts the
 *   Canvas); a browser restoration clears it. Scene resources are disposed on unmount.
 */
import { PerformanceMonitor } from "@react-three/drei";
import { Canvas } from "@react-three/fiber";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { type CapabilitySource, getCapabilities } from "../capabilities";
import { getModeFocus } from "../modes";
import { buildNodeIndex, computeVisuals, type IsolationStyle, type SelectableComponentSource } from "../selection";
import { type ExplorerMode, useExplorerStore } from "../store";
import { useEscapeClearsSelection, useFineHover } from "../useSelectionInput";
import {
  CAMERA_FAR,
  CAMERA_NEAR,
  type CameraPresetSource,
  normalizeCameraPresets,
  pickCameraPreset,
} from "./camera";
import { dprForFactor, INITIAL_QUALITY_FACTOR } from "./quality";
import { buildArticulatedParts } from "../articulation";
import { type EngineAnimationDeclaration, getEngineAnimation, withEngineParts } from "../engineAnimation";
import Scene, { type SceneArticulation, type SceneSelection } from "./Scene";
import { useReducedMotion } from "./useReducedMotion";

type ViewerComponentSource = NonNullable<CapabilitySource["components"]>[number] & SelectableComponentSource;

export interface ViewerProps {
  /** IVF asset path of the model (e.g. `procedural:ae86-demo`). */
  assetPath: string;
  /** IVF manifest `cameras`. */
  cameras?: ReadonlyArray<CameraPresetSource> | undefined;
  /** IVF manifest `systems` (needed to know which components are body parts). */
  systems?: CapabilitySource["systems"] | undefined;
  /** IVF manifest `components`; without them the model is display-only (no selection). */
  components?: ReadonlyArray<ViewerComponentSource> | undefined;
  /** IVF manifest `animations`; the four-stroke cycle can play in Engine mode. */
  animations?: ReadonlyArray<EngineAnimationDeclaration> | undefined;
  /** How non-isolated parts are shown during an isolation (default: dimmed). */
  isolationStyle?: IsolationStyle | undefined;
  /** Active preset id; defaults to the explorer store. */
  cameraId?: string | null | undefined;
  /** Active explorer mode; defaults to the explorer store. */
  mode?: ExplorerMode | null | undefined;
  /** Forces reduced motion (defaults to the `prefers-reduced-motion` preference). */
  reducedMotion?: boolean | undefined;
  /** Called when the WebGL context is lost (the page can switch to the fallback). */
  onContextLost?: (() => void) | undefined;
  /**
   * Renders the demonstration-geometry overlay (default true). A page that keeps its
   * own always-visible label around the viewer (ExplorePage) turns it off to avoid
   * announcing the notice twice.
   */
  showDemoLabel?: boolean | undefined;
  className?: string | undefined;
}

function deviceDpr(): number | undefined {
  return typeof window === "undefined" ? undefined : window.devicePixelRatio;
}

export default function Viewer({
  assetPath,
  cameras,
  cameraId,
  mode,
  reducedMotion,
  onContextLost,
  showDemoLabel = true,
  className,
  systems,
  components,
  animations,
  isolationStyle = "dim",
}: ViewerProps) {
  const { t } = useTranslation();
  const storeCameraId = useExplorerStore((s) => s.cameraId);
  const storeMode = useExplorerStore((s) => s.mode);
  const selectedId = useExplorerStore((s) => s.selectedId);
  const isolatedIds = useExplorerStore((s) => s.isolatedIds);
  const bodyVisible = useExplorerStore((s) => s.bodyVisible);
  const select = useExplorerStore((s) => s.select);
  const hoverEnabled = useFineHover();
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  useEffect(() => {
    if (!hoverEnabled) setHoveredId(null);
  }, [hoverEnabled]);

  const clearSelection = useCallback(() => select(null), [select]);
  useEscapeClearsSelection(clearSelection, components !== undefined);

  const caps = useMemo(
    () => getCapabilities({ ...(systems ? { systems } : {}), ...(components ? { components } : {}) }),
    [systems, components],
  );
  const index = useMemo(() => buildNodeIndex(components), [components]);
  const selectableIds = useMemo(() => new Set(caps.selectableIds), [caps]);
  const bodyIds = useMemo(() => new Set(caps.bodyIds), [caps]);
  const componentIds = useMemo(() => [...new Set(index.values())], [index]);
  const activeMode = mode === undefined ? storeMode : mode;
  const focusIds = useMemo(() => getModeFocus(activeMode, caps), [activeMode, caps]);
  const visuals = useMemo(
    () =>
      computeVisuals({ selectedId, isolatedIds, bodyVisible }, componentIds, {
        hoveredId: hoverEnabled ? hoveredId : null,
        bodyIds,
        isolationStyle,
        focusIds,
      }),
    [selectedId, isolatedIds, bodyVisible, componentIds, hoverEnabled, hoveredId, bodyIds, isolationStyle, focusIds],
  );
  const selection = useMemo<SceneSelection | undefined>(
    () =>
      components === undefined
        ? undefined
        : { index, visuals, selectableIds, hoverEnabled, onSelect: select, onHover: setHoveredId },
    [components, index, visuals, selectableIds, hoverEnabled, select],
  );
  const explode = useExplorerStore((s) => s.explode);
  const openings = useExplorerStore((s) => s.openings);
  const engineAnimation = useMemo(
    () =>
      getEngineAnimation({
        ...(systems ? { systems } : {}),
        ...(components ? { components } : {}),
        ...(animations ? { animations } : {}),
      }),
    [systems, components, animations],
  );
  // The parts do not depend on the mode, so switching modes never resets the openings.
  const parts = useMemo(
    () =>
      withEngineParts(
        buildArticulatedParts({ ...(systems ? { systems } : {}), ...(components ? { components } : {}) }),
        engineAnimation,
      ),
    [systems, components, engineAnimation],
  );
  const engine = activeMode === "engine" && engineAnimation ? engineAnimation : undefined;
  const articulation = useMemo<SceneArticulation | undefined>(
    () => (parts.length === 0 ? undefined : { parts, explode, openings, engine, mode: activeMode }),
    [parts, explode, openings, engine, activeMode],
  );
  const prefersReduced = useReducedMotion();
  const reduced = reducedMotion ?? prefersReduced;

  const presets = useMemo(() => normalizeCameraPresets(cameras), [cameras]);
  const activeCameraId = cameraId === undefined ? storeCameraId : cameraId;
  const preset = useMemo(
    () => pickCameraPreset(presets, { cameraId: activeCameraId, mode: activeMode }),
    [presets, activeCameraId, activeMode],
  );
  // The initial camera only matters for the very first frame; the rig takes over.
  const [initialCamera] = useState(() => ({
    position: preset.position,
    fov: preset.fov,
    near: CAMERA_NEAR,
    far: CAMERA_FAR,
  }));

  const [dpr, setDpr] = useState(() => dprForFactor(INITIAL_QUALITY_FACTOR, deviceDpr()));
  const onQualityChange = useCallback(({ factor }: { factor: number }) => {
    setDpr(dprForFactor(factor, deviceDpr()));
  }, []);
  const onQualityFallback = useCallback(() => setDpr(dprForFactor(0, deviceDpr())), []);

  // WebGL context loss: show a message; it clears itself if the browser restores the
  // context, and "reload" remounts the Canvas (new renderer/context, scene disposed).
  const [contextLost, setContextLost] = useState(false);
  const [canvasKey, setCanvasKey] = useState(0);
  const onContextLostCallback = useRef(onContextLost);
  useEffect(() => {
    onContextLostCallback.current = onContextLost;
  }, [onContextLost]);
  const handleContextLost = useCallback(() => {
    setContextLost(true);
    onContextLostCallback.current?.();
  }, []);
  const handleContextRestored = useCallback(() => setContextLost(false), []);
  const reloadViewer = useCallback(() => {
    setContextLost(false);
    setCanvasKey((key) => key + 1);
  }, []);

  return (
    <div
      role="region"
      aria-label={t("explore.viewer.label")}
      className={["relative h-full min-h-[320px] w-full overflow-hidden bg-carbon", className]
        .filter(Boolean)
        .join(" ")}
      data-testid="explorer-viewer"
    >
      <Canvas
        key={canvasKey}
        frameloop="demand"
        dpr={dpr}
        camera={initialCamera}
        gl={{ antialias: true, powerPreference: "high-performance", alpha: false }}
        aria-label={t("explore.viewer.canvas")}
      >
        <PerformanceMonitor
          factor={INITIAL_QUALITY_FACTOR}
          onChange={onQualityChange}
          onFallback={onQualityFallback}
        />
        <Scene
          assetPath={assetPath}
          preset={preset}
          reducedMotion={reduced}
          onContextLost={handleContextLost}
          onContextRestored={handleContextRestored}
          selection={selection}
          articulation={articulation}
        />
      </Canvas>
      {contextLost ? (
        <div
          role="alert"
          className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-carbon/90 p-6 text-center"
          data-testid="context-lost"
        >
          <p className="max-w-sm font-semibold text-editorial">{t("explore.viewer.contextLost.title")}</p>
          <p className="max-w-sm text-sm text-editorial/80">{t("explore.viewer.contextLost.description")}</p>
          <button
            type="button"
            onClick={reloadViewer}
            className="rounded-sm border border-hairline px-4 py-2 font-mono text-xs uppercase tracking-[0.15em] text-editorial hover:border-signal focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus"
          >
            {t("explore.viewer.contextLost.reload")}
          </button>
        </div>
      ) : null}
      {showDemoLabel ? (
        <p
          role="note"
          className="pointer-events-none absolute left-3 top-3 rounded-sm border border-hairline bg-carbon/80 px-2 py-1 font-mono text-[11px] uppercase tracking-[0.15em] text-editorial"
          data-testid="demo-geometry-label"
        >
          {t("explore.demoNotice")}
        </p>
      ) : null}
      {/* Below the demonstration label, which may take two lines on narrow screens. */}
      {engine ? (
        <p
          role="note"
          className="pointer-events-none absolute left-3 top-16 mr-3 rounded-sm border border-accent bg-carbon/80 px-2 py-1 font-mono text-[11px] uppercase tracking-[0.15em] text-editorial"
          data-testid="engine-animation-notice"
        >
          {t("explore.engine.notice")}
        </p>
      ) : null}
    </div>
  );
}
