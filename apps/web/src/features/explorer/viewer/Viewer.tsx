/**
 * Explorer 3D viewer (F2, F13). Default export so it can be loaded with React.lazy
 * (LazyViewer.tsx): three.js, React Three Fiber and drei live only in this chunk.
 *
 * - Canvas with `frameloop="demand"`: frames are rendered only when something changes
 *   (camera transition, OrbitControls interaction, model load).
 * - Adaptive DPR in [1, 2] driven by drei's PerformanceMonitor (see quality.ts).
 * - Camera presets come from the IVF manifest; the active one follows `cameraId`
 *   and `mode` (explorer store by default) with a smooth transition, instant under
 *   `prefers-reduced-motion`.
 * - The demonstration-geometry notice is a DOM overlay, always visible.
 */
import { PerformanceMonitor } from "@react-three/drei";
import { Canvas } from "@react-three/fiber";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { type CapabilitySource, getCapabilities } from "../capabilities";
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
  className,
  systems,
  components,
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
  const visuals = useMemo(
    () =>
      computeVisuals({ selectedId, isolatedIds, bodyVisible }, componentIds, {
        hoveredId: hoverEnabled ? hoveredId : null,
        bodyIds,
        isolationStyle,
      }),
    [selectedId, isolatedIds, bodyVisible, componentIds, hoverEnabled, hoveredId, bodyIds, isolationStyle],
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
  const parts = useMemo(
    () => buildArticulatedParts({ ...(systems ? { systems } : {}), ...(components ? { components } : {}) }),
    [systems, components],
  );
  const articulation = useMemo<SceneArticulation | undefined>(
    () => (parts.length === 0 ? undefined : { parts, explode, openings }),
    [parts, explode, openings],
  );
  const prefersReduced = useReducedMotion();
  const reduced = reducedMotion ?? prefersReduced;

  const presets = useMemo(() => normalizeCameraPresets(cameras), [cameras]);
  const activeCameraId = cameraId === undefined ? storeCameraId : cameraId;
  const activeMode = mode === undefined ? storeMode : mode;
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
          onContextLost={onContextLost}
          selection={selection}
          articulation={articulation}
        />
      </Canvas>
      <p
        role="note"
        className="pointer-events-none absolute left-3 top-3 rounded-sm border border-hairline bg-carbon/80 px-2 py-1 font-mono text-[11px] uppercase tracking-[0.15em] text-editorial"
        data-testid="demo-geometry-label"
      >
        {t("explore.demoNotice")}
      </p>
    </div>
  );
}
