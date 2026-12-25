/**
 * Controls of the educational four-stroke animation (F5), outside the canvas: play/pause,
 * speed (0.25x to 1x), step by step (45° of crankshaft) and the stroke of each cylinder.
 *
 * Rendered only while the animation is active (Engine mode, 3D view). Mounting starts the
 * cycle — paused under `prefers-reduced-motion` — and unmounting stops it. The "not a
 * physical simulation" notice is drawn by the Viewer, over the animation itself.
 * No Three.js import.
 */
import { useEffect, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { buttonClasses } from "../../components/ui/Button";
import { type EngineAnimation, PLAYBACK_SPEEDS, useEnginePlaybackStore } from "./engineAnimation";
import { getEngineState, type Stroke } from "./engineKinematics";
import { useExplorerStore } from "./store";
import { useReducedMotion } from "./viewer/useReducedMotion";

export interface EngineAnimationControlsProps {
  animation: EngineAnimation;
  className?: string | undefined;
}

const SMALL_BUTTON = "px-3 py-2";

function StrokeLegend({ animation }: { animation: EngineAnimation }) {
  const { t } = useTranslation();
  const { params } = animation;
  // A string, so the legend re-renders when a stroke changes and not on every frame.
  const strokes = useEnginePlaybackStore((s) =>
    getEngineState(s.angle, params)
      .cylinders.map((c) => c.stroke)
      .join(","),
  ).split(",") as Stroke[];
  return (
    <ul aria-label={t("explore.engine.legend")} className="grid grid-cols-2 gap-2" data-testid="stroke-legend">
      {strokes.map((stroke, index) => (
        <li
          key={index}
          data-cylinder={index + 1}
          data-stroke={stroke}
          className={[
            "rounded-sm border px-2 py-1 text-sm",
            stroke === "power" ? "border-accent text-accent" : "border-hairline text-paper",
          ].join(" ")}
        >
          <span className="block font-mono text-[11px] text-muted">
            {t("explore.engine.cylinder", { number: index + 1 })}
          </span>{" "}
          {t(`explore.engine.strokes.${stroke}`)}
        </li>
      ))}
    </ul>
  );
}

export function EngineAnimationControls({ animation, className }: EngineAnimationControlsProps) {
  const { t } = useTranslation();
  const headingId = useId();
  const speedId = useId();
  const reduced = useReducedMotion();
  const [autoplay] = useState(!reduced);
  const playing = useEnginePlaybackStore((s) => s.playing);
  const speed = useEnginePlaybackStore((s) => s.speed);
  // Only read while paused: the angle would re-render the panel on every frame.
  const pausedDegrees = useEnginePlaybackStore((s) => (s.playing ? null : Math.round((s.angle * 180) / Math.PI)));
  const { start, stop, setPlaying, setSpeed, step } = useEnginePlaybackStore.getState();

  const { isolatableIds, params } = animation;
  const isolatedIds = useExplorerStore((s) => s.isolatedIds);
  const isolate = useExplorerStore((s) => s.isolate);
  const movingShown =
    isolatedIds.length === isolatableIds.length && isolatableIds.every((id) => isolatedIds.includes(id));

  useEffect(() => {
    start(autoplay);
    return stop;
  }, [animation, autoplay, start, stop]);

  // The preference can be turned on while the engine is running.
  useEffect(() => {
    if (reduced) setPlaying(false);
  }, [reduced, setPlaying]);

  return (
    <section
      aria-labelledby={headingId}
      className={["flex flex-col gap-3", className].filter(Boolean).join(" ")}
      data-testid="engine-animation-controls"
    >
      <h2 id={headingId} className="font-mono text-xs uppercase tracking-[0.2em] text-muted">
        {t("explore.engine.title")}
      </h2>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={buttonClasses("primary", SMALL_BUTTON)} onClick={() => setPlaying(!playing)}>
          {t(playing ? "explore.engine.pause" : "explore.engine.play")}
        </button>
        <button type="button" className={buttonClasses("outline", SMALL_BUTTON)} onClick={() => step(-1)}>
          {t("explore.engine.previousStep")}
        </button>
        <button type="button" className={buttonClasses("outline", SMALL_BUTTON)} onClick={() => step(1)}>
          {t("explore.engine.nextStep")}
        </button>
      </div>
      <div className="flex items-center gap-3 text-sm text-paper">
        <label htmlFor={speedId}>{t("explore.engine.speed")}</label>
        <select
          id={speedId}
          value={speed}
          onChange={(event) => setSpeed(Number(event.currentTarget.value))}
          className="min-h-11 rounded-sm border border-muted bg-panel px-3 font-mono text-paper"
        >
          {PLAYBACK_SPEEDS.map((value) => (
            <option key={value} value={value}>
              {`${value}x`}
            </option>
          ))}
        </select>
      </div>
      <p role="status" className="text-sm text-muted">
        {pausedDegrees === null
          ? t("explore.engine.playing")
          : t("explore.engine.pausedAt", { degrees: pausedDegrees })}
      </p>
      <StrokeLegend animation={animation} />
      <p className="text-xs text-muted">
        {t("explore.engine.firingOrder", { order: params.firingOrder.join("-") })}
      </p>
      {isolatableIds.length > 0 ? (
        <button
          type="button"
          aria-pressed={movingShown}
          className={buttonClasses("outline", `self-start ${SMALL_BUTTON}`)}
          onClick={() => isolate(movingShown ? [] : isolatableIds)}
        >
          {t("explore.engine.showMoving")}
        </button>
      ) : null}
    </section>
  );
}

export default EngineAnimationControls;
