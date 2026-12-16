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
import { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { type ExplorerMode, useExplorerStore } from "../store";
import {
  CAMERA_FAR,
  CAMERA_NEAR,
  type CameraPresetSource,
  normalizeCameraPresets,
  pickCameraPreset,
} from "./camera";
import { dprForFactor, INITIAL_QUALITY_FACTOR } from "./quality";
import Scene from "./Scene";
import { useReducedMotion } from "./useReducedMotion";

export interface ViewerProps {
  /** IVF asset path of the model (e.g. `procedural:ae86-demo`). */
  assetPath: string;
  /** IVF manifest `cameras`. */
  cameras?: ReadonlyArray<CameraPresetSource> | undefined;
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
}: ViewerProps) {
  const { t } = useTranslation();
  const storeCameraId = useExplorerStore((s) => s.cameraId);
  const storeMode = useExplorerStore((s) => s.mode);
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
        <Scene assetPath={assetPath} preset={preset} reducedMotion={reduced} onContextLost={onContextLost} />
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
