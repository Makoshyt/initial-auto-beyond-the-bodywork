/**
 * R3F scene content of the explorer viewer: sober studio lighting with a local
 * procedural environment (Lightformers rendered into a cube map once — no remote HDR),
 * a neutral floor, the package model and the camera rig (OrbitControls with zoom and
 * polar-angle limits + smooth preset transitions).
 *
 * All decisions (limits, poses, easing) live in pure modules (camera.ts, quality.ts);
 * this file only copies them into Three.js objects. Must be rendered inside <Canvas>.
 */
import { Environment, Lightformer, OrbitControls } from "@react-three/drei";
import { type ThreeEvent, useFrame, useThree } from "@react-three/fiber";
import { type ComponentRef, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { type Camera, PerspectiveCamera } from "three";
import { palette } from "../../../design/tokens";
import {
  approach,
  type ArticulatedPart,
  EXPLODE_RATE_PER_SECOND,
  OPENING_RATE_PER_SECOND,
  stepOpenings,
} from "../articulation";
import { computeEngineMotions, type EngineAnimation, useEnginePlaybackStore } from "../engineAnimation";
import { clamp01, type ExplorerMode } from "../store";
import { type ArticulationController, createArticulationController } from "./articulator";
import { type ComponentVisual, isClickGesture, isVisualPickable, type PickHit, pickComponent } from "../selection";
import { createHighlightController, type HighlightController } from "./highlight";
import {
  type CameraPose,
  type CameraPreset,
  createCameraRigController,
  orbitLimits,
  presetPose,
} from "./camera";
import { watchContextLoss } from "./contextLoss";
import { collectObject3DResources, disposeResources } from "./dispose";
import { createViewerModel, type ViewerModel } from "./models";

type OrbitControlsHandle = ComponentRef<typeof OrbitControls>;

export function StudioLighting() {
  return (
    <>
      <hemisphereLight args={[palette.editorial, palette.carbon, 0.35]} />
      <directionalLight position={[5, 8, 4]} intensity={1.6} />
      <directionalLight position={[-6, 4, -5]} intensity={0.5} />
      {/* Local procedural environment: rendered once (frames=1), nothing downloaded. */}
      <Environment frames={1} resolution={128} background={false} environmentIntensity={0.6}>
        <Lightformer form="rect" intensity={2} position={[0, 6, 0]} rotation={[Math.PI / 2, 0, 0]} scale={[10, 4, 1]} />
        <Lightformer form="rect" intensity={1} position={[-6, 2, 2]} rotation={[0, Math.PI / 2, 0]} scale={[8, 2, 1]} />
        <Lightformer form="rect" intensity={1} position={[6, 2, -2]} rotation={[0, -Math.PI / 2, 0]} scale={[8, 2, 1]} />
        <Lightformer form="ring" color={palette.signal} intensity={0.4} position={[0, 2, -8]} scale={3} />
      </Environment>
    </>
  );
}

export function StudioFloor() {
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.001, 0]} name="Viewer_Floor">
      <circleGeometry args={[7, 48]} />
      <meshStandardMaterial color={palette.graphite} roughness={0.92} metalness={0} />
    </mesh>
  );
}

/**
 * Builds the model of the asset path on mount and disposes it on unmount (and when
 * the path changes). Created inside an effect, so StrictMode double-mounting builds
 * and releases a separate instance instead of reusing a disposed one.
 */
export function ViewerModelNode({
  assetPath,
  selection,
  articulation,
  reducedMotion = false,
}: {
  assetPath: string;
  selection?: SceneSelection | undefined;
  articulation?: SceneArticulation | undefined;
  reducedMotion?: boolean | undefined;
}) {
  const [model, setModel] = useState<ViewerModel | null>(null);
  const invalidate = useThree((s) => s.invalidate);

  useEffect(() => {
    const created = createViewerModel(assetPath);
    setModel(created);
    invalidate();
    return () => {
      created?.dispose();
      setModel(null);
    };
  }, [assetPath, invalidate]);

  useArticulation(model, articulation, reducedMotion);

  if (!model) return null;
  if (!selection) return <primitive object={model.root} />;
  return <SelectableModel model={model} selection={selection} />;
}

/** Exploded view and openings handed from the Viewer to the scene (math in articulation.ts). */
export interface SceneArticulation {
  /** Parts that move (explode offset and/or open hinge declared by the package). */
  parts: readonly ArticulatedPart[];
  /**
   * Explode factor 0..1. Applied immediately (it follows the slider), except when it
   * changes together with `mode`: then it travels smoothly unless reduced motion.
   */
  explode: number;
  /** Active explorer mode, only used to recognise a mode change. */
  mode?: ExplorerMode | null | undefined;
  /** Target opening factor 0..1 by component id (animated unless reduced motion). */
  openings: Readonly<Record<string, number>>;
  /**
   * Four-stroke animation while it is active (Engine mode); its parts must be in `parts`.
   * The crank angle comes from the playback store, not from props (it changes per frame).
   */
  engine?: EngineAnimation | undefined;
}

/**
 * Moves the model nodes: explode offsets follow the slider immediately; openings, and
 * the explosion when the mode changes, travel smoothly towards the store values
 * (instantly under reduced motion); the engine animation follows the playback store.
 * With `frameloop="demand"`, frames are requested only while something is moving.
 * The controller restores every node to its rest transform when it is disposed.
 */
function useArticulation(
  model: ViewerModel | null,
  articulation: SceneArticulation | undefined,
  reducedMotion: boolean,
): void {
  const invalidate = useThree((s) => s.invalidate);
  const parts = articulation?.parts;
  const [controller, setController] = useState<ArticulationController | null>(null);
  const displayed = useRef<Record<string, number>>({});
  const displayedExplode = useRef(0);
  const target = useRef<{
    explode: number;
    openings: Readonly<Record<string, number>>;
    reduced: boolean;
    engine: EngineAnimation | undefined;
    mode: ExplorerMode | null | undefined;
  }>({ explode: 0, openings: {}, reduced: reducedMotion, engine: undefined, mode: undefined });

  /** Writes the current pose (displayed explosion and openings, crank angle) to the nodes. */
  const writePose = useCallback((to: ArticulationController) => {
    const { engine } = target.current;
    const motions = engine ? computeEngineMotions(useEnginePlaybackStore.getState().angle, engine) : undefined;
    to.apply(displayedExplode.current, displayed.current, motions);
  }, []);

  useEffect(() => {
    if (!model || !parts || parts.length === 0) return;
    const created = createArticulationController(model.root, parts);
    displayed.current = {};
    setController(created);
    return () => {
      created.dispose();
      setController(null);
    };
  }, [model, parts]);

  const explode = clamp01(articulation?.explode ?? 0);
  const openings = articulation?.openings;
  const engine = articulation?.engine;
  const mode = articulation?.mode;
  useEffect(() => {
    const previous = target.current;
    target.current = { explode, openings: openings ?? {}, reduced: reducedMotion, engine, mode };
    // Smooth only on a mode change; other updates leave a running transition alone.
    const slid = explode !== previous.explode && mode === previous.mode;
    if (!controller || reducedMotion || slid) displayedExplode.current = explode;
    if (!controller) return;
    if (reducedMotion) {
      displayed.current = stepOpenings(displayed.current, target.current.openings, controller.partIds, 0, Infinity).values;
    }
    writePose(controller);
    invalidate();
  }, [controller, explode, openings, reducedMotion, engine, mode, writePose, invalidate]);

  // Outside the frame loop: pressing play starts it, a step while paused draws one frame.
  useEffect(() => {
    if (!controller || !engine) return;
    return useEnginePlaybackStore.subscribe((state, previous) => {
      if (state.playing) {
        if (!previous.playing) invalidate();
      } else if (state.angle !== previous.angle) {
        writePose(controller);
        invalidate();
      }
    });
  }, [controller, engine, writePose, invalidate]);

  useFrame((_, delta) => {
    if (!controller) return;
    const { explode: explodeTarget, openings: o, reduced, engine: running } = target.current;
    const step = stepOpenings(displayed.current, o, controller.partIds, delta, reduced ? Infinity : OPENING_RATE_PER_SECOND);
    const exploding = displayedExplode.current !== explodeTarget;
    const playback = useEnginePlaybackStore.getState();
    const animating = running !== undefined && playback.playing;
    if (!step.changed && !animating && !exploding) return;
    if (step.changed) displayed.current = step.values;
    if (exploding) {
      const rate = reduced ? Infinity : EXPLODE_RATE_PER_SECOND;
      displayedExplode.current = approach(displayedExplode.current, explodeTarget, delta, rate);
    }
    if (animating) playback.advance(delta, running.params.cycleSeconds);
    writePose(controller);
    // This frame renders the new pose; keep requesting frames only while moving.
    if (animating || !step.done || displayedExplode.current !== explodeTarget) invalidate();
  });
}

/** Selection wiring handed from the Viewer to the scene (all decisions in selection.ts). */
export interface SceneSelection {
  /** nodeName → component id. */
  index: ReadonlyMap<string, string>;
  /** Visual state per component id. */
  visuals: ReadonlyMap<string, ComponentVisual>;
  /** Selectable component ids declared by the package. */
  selectableIds: ReadonlySet<string>;
  /** Whether hover feedback is enabled (fine pointer devices only). */
  hoverEnabled: boolean;
  onSelect: (id: string | null) => void;
  onHover: (id: string | null) => void;
}

/**
 * Raycast by click/tap (R3F pointer events) mapped to IVF components, and material
 * swaps for highlight/isolation through a per-model highlight controller.
 */
function SelectableModel({ model, selection }: { model: ViewerModel; selection: SceneSelection }) {
  const invalidate = useThree((s) => s.invalidate);
  const { index, visuals, selectableIds, hoverEnabled, onSelect, onHover } = selection;
  const [controller, setController] = useState<HighlightController | null>(null);

  // Created in an effect (not useMemo) so StrictMode re-mounts get a live controller.
  useEffect(() => {
    const created = createHighlightController(model.root, index);
    setController(created);
    return () => {
      created.dispose();
      setController(null);
    };
  }, [model, index]);

  useEffect(() => {
    if (!controller) return;
    controller.apply(visuals);
    invalidate();
  }, [controller, visuals, invalidate]);

  const isPickable = (id: string) => selectableIds.has(id) && isVisualPickable(visuals.get(id) ?? "normal");
  const pick = (event: { intersections: ReadonlyArray<PickHit> }) =>
    pickComponent(event.intersections, index, isPickable);

  return (
    <primitive
      object={model.root}
      onClick={(event: ThreeEvent<MouseEvent>) => {
        if (!isClickGesture(event.delta)) return;
        event.stopPropagation();
        const id = pick(event);
        if (id !== null) onSelect(id);
      }}
      onPointerMove={
        hoverEnabled
          ? (event: ThreeEvent<PointerEvent>) => {
              if (event.pointerType !== "mouse" && event.pointerType !== "pen") return;
              event.stopPropagation();
              onHover(pick(event));
            }
          : undefined
      }
      onPointerOut={hoverEnabled ? () => onHover(null) : undefined}
    />
  );
}

function currentPose(camera: Camera, controls: OrbitControlsHandle | null, fallback: CameraPose): CameraPose {
  const target = controls?.target;
  return {
    position: [camera.position.x, camera.position.y, camera.position.z],
    target: target ? [target.x, target.y, target.z] : [...fallback.target],
    fov: camera instanceof PerspectiveCamera ? camera.fov : fallback.fov,
  };
}

function applyPose(camera: Camera, controls: OrbitControlsHandle | null, pose: CameraPose): void {
  camera.position.set(pose.position[0], pose.position[1], pose.position[2]);
  if (camera instanceof PerspectiveCamera && camera.fov !== pose.fov) {
    camera.fov = pose.fov;
    camera.updateProjectionMatrix();
  }
  if (controls) controls.target.set(pose.target[0], pose.target[1], pose.target[2]);
  else camera.lookAt(pose.target[0], pose.target[1], pose.target[2]);
}

/**
 * OrbitControls limited by the active preset, and smooth transitions between
 * presets. The first pose and every pose under reduced motion are applied instantly.
 * Controls are disabled while a transition runs (no fight with the user and no
 * distance clamping half-way between presets with different zoom limits).
 */
export function CameraRig({ preset, reducedMotion }: { preset: CameraPreset; reducedMotion: boolean }) {
  const camera = useThree((s) => s.camera);
  const invalidate = useThree((s) => s.invalidate);
  const controlsRef = useRef<OrbitControlsHandle | null>(null);
  const rig = useMemo(() => createCameraRigController(), []);
  const firstPose = useRef(true);
  const limits = orbitLimits(preset);

  useEffect(() => {
    const controls = controlsRef.current;
    const to = presetPose(preset);
    const instant = reducedMotion || firstPose.current;
    firstPose.current = false;
    rig.start(currentPose(camera, controls, to), to, performance.now(), { reducedMotion: instant });
    if (controls) controls.enabled = false;
    invalidate();
  }, [preset, reducedMotion, camera, rig, invalidate]);

  useEffect(() => () => rig.cancel(), [rig]);

  useFrame(() => {
    const result = rig.step(performance.now());
    if (!result) return;
    const controls = controlsRef.current;
    applyPose(camera, controls, result.pose);
    if (result.done) {
      if (controls) {
        controls.enabled = true;
        controls.update();
      }
    }
    invalidate();
  });

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enablePan={false}
      enableDamping={!reducedMotion}
      dampingFactor={0.08}
      rotateSpeed={0.7}
      zoomSpeed={0.8}
      minDistance={limits.minDistance}
      maxDistance={limits.maxDistance}
      minPolarAngle={limits.minPolarAngle}
      maxPolarAngle={limits.maxPolarAngle}
    />
  );
}

/**
 * Reports WebGL context loss and restoration (F9) and stops listening on unmount.
 * After a restoration, a frame is requested so the scene is redrawn (frameloop demand).
 */
export function ContextLossWatcher({
  onContextLost,
  onContextRestored,
}: {
  onContextLost?: (() => void) | undefined;
  onContextRestored?: (() => void) | undefined;
}) {
  const gl = useThree((s) => s.gl);
  const invalidate = useThree((s) => s.invalidate);
  const callbacks = useRef({ onContextLost, onContextRestored });
  useEffect(() => {
    callbacks.current = { onContextLost, onContextRestored };
  }, [onContextLost, onContextRestored]);

  useEffect(
    () =>
      watchContextLoss(gl.domElement, {
        onLost: () => callbacks.current.onContextLost?.(),
        onRestored: () => {
          callbacks.current.onContextRestored?.();
          invalidate();
        },
      }),
    [gl, invalidate],
  );

  return null;
}

/**
 * On unmount, disposes every geometry, material and texture of the whole R3F scene
 * (floor, environment map, model, highlight variants) and clears the renderer lists.
 *
 * - Rendered as the FIRST child of the scene with a layout-effect cleanup: React runs
 *   it before the sibling objects are detached, so the snapshot sees the full tree.
 * - Disposal is deferred one task and cancelled if the component mounts again
 *   (StrictMode's simulated unmount must not release resources still in use).
 * Model-specific disposers stay in place; dispose() is idempotent in practice.
 */
export function SceneResourceDisposer() {
  const scene = useThree((s) => s.scene);
  const gl = useThree((s) => s.gl);
  const pending = useRef<ReturnType<typeof setTimeout> | null>(null);
  useLayoutEffect(() => {
    if (pending.current !== null) {
      clearTimeout(pending.current);
      pending.current = null;
    }
    return () => {
      const resources = collectObject3DResources(scene);
      pending.current = setTimeout(() => {
        pending.current = null;
        disposeResources(resources);
        gl.renderLists?.dispose();
      }, 0);
    };
  }, [scene, gl]);
  return null;
}

export interface SceneProps {
  assetPath: string;
  preset: CameraPreset;
  reducedMotion: boolean;
  onContextLost?: (() => void) | undefined;
  onContextRestored?: (() => void) | undefined;
  /** Selection/highlight wiring; without it the model is display-only. */
  selection?: SceneSelection | undefined;
  /** Exploded view and openings; without it the model stays at rest. */
  articulation?: SceneArticulation | undefined;
}

export default function Scene({
  assetPath,
  preset,
  reducedMotion,
  onContextLost,
  onContextRestored,
  selection,
  articulation,
}: SceneProps) {
  return (
    <>
      {/* First child on purpose: its unmount cleanup runs before the siblings detach. */}
      <SceneResourceDisposer />
      <color attach="background" args={[palette.carbon]} />
      <StudioLighting />
      <StudioFloor />
      <ViewerModelNode
        assetPath={assetPath}
        selection={selection}
        articulation={articulation}
        reducedMotion={reducedMotion}
      />
      <CameraRig preset={preset} reducedMotion={reducedMotion} />
      <ContextLossWatcher onContextLost={onContextLost} onContextRestored={onContextRestored} />
    </>
  );
}
