/**
 * Exploded view and openings controls (F2), outside the canvas, keyboard accessible.
 *
 * - Labelled range slider 0..1 for the exploded view (only when the package declares
 *   explode offsets).
 * - Toggles to hide the body, open the hood and open the doors (only when the package
 *   declares them: `hide` on body components, `open` hinges on hood/door components).
 * - "Restore" puts the explorer back in the view the package opens with (assembled,
 *   closed, no selection/isolation, default camera, first supported mode).
 *
 * State lives in the explorer store shared with the 3D viewer. No Three.js import.
 */
import { useId, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { buttonClasses } from "../../components/ui/Button";
import { allOpen, EXPLODE_STEP, toggledGroupOpenings } from "./articulation";
import { type CapabilitySource, getCapabilities } from "./capabilities";
import { getHomeView } from "./modes";
import { useExplorerStore } from "./store";

export interface ArticulationControlsProps {
  systems?: CapabilitySource["systems"] | undefined;
  components?: CapabilitySource["components"] | undefined;
  className?: string | undefined;
}

const TOGGLE =
  "min-h-11 rounded-sm border px-3 py-2 font-mono text-[11px] uppercase tracking-[0.15em] transition-colors";

function toggleClasses(pressed: boolean): string {
  return [TOGGLE, pressed ? "border-accent text-accent" : "border-hairline text-paper hover:border-muted"].join(" ");
}

export function ArticulationControls({ systems, components, className }: ArticulationControlsProps) {
  const { t } = useTranslation();
  const sliderId = useId();
  const headingId = useId();
  const explode = useExplorerStore((s) => s.explode);
  const openings = useExplorerStore((s) => s.openings);
  const bodyVisible = useExplorerStore((s) => s.bodyVisible);
  const setExplode = useExplorerStore((s) => s.setExplode);
  const setOpening = useExplorerStore((s) => s.setOpening);
  const toggleBody = useExplorerStore((s) => s.toggleBody);
  const applyView = useExplorerStore((s) => s.applyView);
  const isolatedCount = useExplorerStore((s) => s.isolatedIds.length);
  const selectedId = useExplorerStore((s) => s.selectedId);
  const mode = useExplorerStore((s) => s.mode);
  const cameraId = useExplorerStore((s) => s.cameraId);

  const caps = useMemo(
    () => getCapabilities({ ...(systems ? { systems } : {}), ...(components ? { components } : {}) }),
    [systems, components],
  );
  const { supports, hoodIds, doorIds } = caps;
  const home = useMemo(() => getHomeView(caps), [caps]);

  const hoodOpen = allOpen(openings, hoodIds);
  const doorsOpen = allOpen(openings, doorIds);
  const percent = Math.round(explode * 100);
  const anyOpening = Object.values(openings).some((v) => v > 0);
  const pristine =
    explode === home.explode &&
    !anyOpening &&
    bodyVisible === home.bodyVisible &&
    isolatedCount === 0 &&
    selectedId === null &&
    mode === home.mode &&
    cameraId === home.cameraId;

  const toggleGroup = (ids: readonly string[]) => {
    for (const [id, value] of Object.entries(toggledGroupOpenings(openings, ids))) setOpening(id, value);
  };

  return (
    <section
      aria-labelledby={headingId}
      className={["flex flex-col gap-3", className].filter(Boolean).join(" ")}
      data-testid="articulation-controls"
    >
      <h2 id={headingId} className="font-mono text-xs uppercase tracking-[0.2em] text-muted">
        {t("explore.controls.title")}
      </h2>
      {supports.exploded ? (
        <div className="flex flex-col gap-1">
          <div className="flex justify-between text-sm text-paper">
            <label htmlFor={sliderId}>{t("explore.controls.explode")}</label>
            <output htmlFor={sliderId} className="font-mono text-muted" data-testid="explode-value">
              {percent}%
            </output>
          </div>
          <input
            id={sliderId}
            type="range"
            min={0}
            max={1}
            step={EXPLODE_STEP}
            value={explode}
            aria-valuetext={t("explore.controls.explodeValue", { percent })}
            onChange={(event) => setExplode(Number(event.currentTarget.value))}
            className="w-full accent-[var(--color-accent,currentColor)]"
          />
        </div>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {supports.hideBody ? (
          <button type="button" aria-pressed={!bodyVisible} className={toggleClasses(!bodyVisible)} onClick={toggleBody}>
            {t("explore.controls.hideBody")}
          </button>
        ) : null}
        {supports.openHood ? (
          <button
            type="button"
            aria-pressed={hoodOpen}
            className={toggleClasses(hoodOpen)}
            onClick={() => toggleGroup(hoodIds)}
          >
            {t("explore.controls.openHood")}
          </button>
        ) : null}
        {supports.openDoors ? (
          <button
            type="button"
            aria-pressed={doorsOpen}
            className={toggleClasses(doorsOpen)}
            onClick={() => toggleGroup(doorIds)}
          >
            {t("explore.controls.openDoors")}
          </button>
        ) : null}
        <button
          type="button"
          className={buttonClasses("outline", "px-3 py-2")}
          disabled={pristine}
          onClick={() => applyView(home)}
        >
          {t("explore.controls.restore")}
        </button>
      </div>
    </section>
  );
}

export default ArticulationControls;
