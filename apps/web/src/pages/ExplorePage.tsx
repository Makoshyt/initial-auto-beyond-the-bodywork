/**
 * 3D explorer route `/explore/:vehicleId` (F2, F3, F9).
 *
 * 1. Loads the vehicle package from the active VehicleRepository (bundled or catalog API),
 *    validated with the IVF validator, and derives its capabilities (useVehiclePackage.ts).
 * 2. Shows the viewer full height with a minimal toolbar: only the modes the package
 *    supports, plus the actions it declares (exploded view, hide body, hood, doors,
 *    restore) and the component list for selection/isolation.
 * 3. The "demonstration geometry" label is rendered by this page and stays visible
 *    in every state (viewer, loading, no WebGL).
 * 4. Unknown vehicles and invalid packages get a friendly message instead of a crash.
 *
 * three.js is reached only through LazyViewer (dynamic import), and only when the
 * viewer is chosen (renderMode.ts). The page shows ExplorerFallback (static
 * illustration + every component grouped by system + the same PartPanel) when WebGL is
 * missing, when the WebGL context is lost, or when the user turns on "Lite mode"
 * (remembered in localStorage).
 */
import { useCallback, useEffect, useId, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router-dom";
import { buttonClasses } from "../components/ui/Button";
import { HowItWorksSection } from "../features/education/HowItWorksSection";
import { ArticulationControls } from "../features/explorer/ArticulationControls";
import { ComponentList } from "../features/explorer/ComponentList";
import { getEngineAnimation } from "../features/explorer/engineAnimation";
import { EngineAnimationControls } from "../features/explorer/EngineAnimationControls";
import { ExplorerFallback } from "../features/explorer/ExplorerFallback";
import { localizeText } from "../features/explorer/localize";
import { getHomeView, getLeadSystemIds } from "../features/explorer/modes";
import { ModeToolbar } from "../features/explorer/ModeToolbar";
import { chooseExplorerView, readLitePreference, writeLitePreference } from "../features/explorer/renderMode";
import { useExplorerStore } from "../features/explorer/store";
import { useVehiclePackage } from "../features/explorer/useVehiclePackage";
import { MAX_DISPLAYED_ERRORS, type VehiclePackageResult } from "../features/explorer/vehiclePackages";
import { LazyViewer } from "../features/explorer/viewer/LazyViewer";
import { detectWebGL } from "../features/explorer/webgl";
import { PartPanel } from "../features/part/PartPanel";
import { isValidVehicleId } from "../vehicleId.js";
import { NotFoundPage } from "./NotFoundPage.js";

const LINK = "mt-8 inline-block text-accent underline";

function PackageProblem({ result }: { result: Exclude<VehiclePackageResult, { status: "ok" }> }) {
  const { t } = useTranslation();
  const key = result.status === "not-found" ? "explore.notFound" : "explore.invalid";
  const shown = result.status === "invalid" ? result.errors.slice(0, MAX_DISPLAYED_ERRORS) : [];
  const hidden = result.status === "invalid" ? result.errors.length - shown.length : 0;
  return (
    <section aria-labelledby="explore-problem-title" className="mx-auto max-w-3xl" data-testid={`explore-${result.status}`}>
      <title>{`${t(`${key}.title`)} · ${t("app.titleSuffix")}`}</title>
      <p className="font-mono text-xs uppercase tracking-[0.3em] text-accent">{t("explore.eyebrow")}</p>
      <h1 id="explore-problem-title" className="mt-2 text-4xl font-black uppercase">
        {t(`${key}.title`)}
      </h1>
      <p className="mt-4 text-muted">{t(`${key}.description`, { vehicleId: result.vehicleId })}</p>
      {shown.length > 0 ? (
        <details className="mt-6 text-sm">
          <summary className="cursor-pointer text-paper">{t("explore.invalid.details")}</summary>
          <ul className="mt-2 flex flex-col gap-1 font-mono text-xs text-muted">
            {shown.map((error, index) => (
              <li key={`${error.path}-${index}`}>
                <code>{error.path || "/"}</code> — {error.message}
              </li>
            ))}
            {hidden > 0 ? <li>{t("explore.invalid.more", { count: hidden })}</li> : null}
          </ul>
        </details>
      ) : null}
      <Link to="/garage" className={LINK}>
        {t("explore.backToGarage")}
      </Link>
    </section>
  );
}

function DemoLabel() {
  const { t } = useTranslation();
  return (
    <p
      role="note"
      className="pointer-events-none absolute left-3 top-3 z-10 rounded-sm border border-hairline bg-carbon/80 px-2 py-1 font-mono text-[11px] uppercase tracking-[0.15em] text-editorial"
      data-testid="demo-geometry-label"
    >
      {t("explore.demoNotice")}
    </p>
  );
}

function LiteModeToggle({ lite, onChange }: { lite: boolean; onChange: (lite: boolean) => void }) {
  const { t } = useTranslation();
  const hintId = useId();
  return (
    <div className="mt-3 flex flex-col gap-1">
      <button
        type="button"
        aria-pressed={lite}
        aria-describedby={hintId}
        className={buttonClasses("outline", "self-start px-3 py-2")}
        onClick={() => onChange(!lite)}
        data-testid="lite-mode-toggle"
      >
        {t("explore.lite.toggle")}
      </button>
      <p id={hintId} className="text-xs text-muted">
        {t("explore.lite.hint")}
      </p>
    </div>
  );
}

function Explorer({ result }: { result: Extract<VehiclePackageResult, { status: "ok" }> }) {
  const { t, i18n } = useTranslation();
  const language = i18n.resolvedLanguage ?? i18n.language;
  const { manifest, capabilities, assetPath, vehicleId } = result;
  const [webgl] = useState(() => detectWebGL());
  const [contextLost, setContextLost] = useState(false);
  const [lite, setLiteState] = useState(() => readLitePreference());
  const view = chooseExplorerView({ webgl, contextLost, lite });
  const onContextLost = useCallback(() => setContextLost(true), []);
  const retry3D = useCallback(() => setContextLost(false), []);
  const setLite = useCallback((next: boolean) => {
    writeLitePreference(next);
    setLiteState(next);
  }, []);
  const exitLite = useCallback(() => setLite(false), [setLite]);
  const engineAnimation = useMemo(() => getEngineAnimation(manifest), [manifest]);
  const mode = useExplorerStore((s) => s.mode);
  const applyView = useExplorerStore((s) => s.applyView);
  const reset = useExplorerStore((s) => s.reset);
  const leadSystemIds = useMemo(
    () => getLeadSystemIds(mode, capabilities, manifest.components),
    [mode, capabilities, manifest],
  );

  // Fresh explorer state per vehicle; start in the first supported mode.
  useEffect(() => {
    applyView(getHomeView(capabilities));
    return () => reset();
  }, [vehicleId, capabilities, reset, applyView]);

  const title = t("explore.title", { vehicleId });
  const name = localizeText(manifest.name, language) || `${manifest.vehicle.manufacturer} ${manifest.vehicle.model}`;

  return (
    <section
      aria-labelledby="explore-title"
      className="-mx-margin -my-10 flex min-h-[560px] flex-col lg:h-[calc(100dvh-4rem)] lg:flex-row"
      data-testid="explore-page"
    >
      <title>{`${title} · ${t("app.titleSuffix")}`}</title>
      <div className="relative flex min-h-[60vh] flex-1 flex-col bg-carbon lg:min-h-0">
        <DemoLabel />
        {view.kind === "viewer" ? (
          <>
            <div className="relative flex-1">
              <LazyViewer
                assetPath={assetPath}
                cameras={manifest.cameras}
                systems={manifest.systems}
                components={manifest.components}
                animations={manifest.animations}
                showDemoLabel={false}
                onContextLost={onContextLost}
                className="absolute inset-0"
              />
            </div>
            <div className="pointer-events-none absolute inset-x-0 bottom-3 flex justify-center px-3">
              <ModeToolbar capabilities={capabilities} className="pointer-events-auto" />
            </div>
          </>
        ) : (
          <div className="relative flex-1 lg:overflow-y-auto">
            <ExplorerFallback
              reason={view.reason}
              systems={manifest.systems}
              components={manifest.components}
              onRetry={retry3D}
              onExitLite={exitLite}
            />
          </div>
        )}
        <PartPanel
          systems={manifest.systems}
          components={manifest.components}
          references={manifest.references}
          allSelectable={view.kind === "fallback"}
        />
      </div>
      <aside
        aria-label={t("explore.panelLabel")}
        className="flex flex-col gap-6 overflow-y-auto border-t border-hairline px-margin py-6 lg:w-96 lg:border-l lg:border-t-0"
      >
        <header>
          <p className="font-mono text-xs uppercase tracking-[0.3em] text-accent">{t("explore.eyebrow")}</p>
          <h1 id="explore-title" className="mt-1 text-2xl font-black uppercase">
            {title}
          </h1>
          <p className="mt-1 text-sm text-muted">{name}</p>
          <Link to={`/garage/${encodeURIComponent(vehicleId)}`} className="mt-2 inline-block text-sm text-accent underline">
            {t("explore.back")}
          </Link>
          {webgl ? <LiteModeToggle lite={lite} onChange={setLite} /> : null}
        </header>
        {view.kind === "viewer" && mode === "engine" && engineAnimation ? (
          <EngineAnimationControls animation={engineAnimation} />
        ) : null}
        <ArticulationControls systems={manifest.systems} components={manifest.components} />
        {/* In the fallback the component list lives in ExplorerFallback (one list only). */}
        {view.kind === "viewer" ? (
          <ComponentList systems={manifest.systems} components={manifest.components} leadSystemIds={leadSystemIds} />
        ) : null}
        <HowItWorksSection manifest={manifest} variant="panel" />
      </aside>
    </section>
  );
}

export default function ExplorePage() {
  const { vehicleId } = useParams();
  if (!isValidVehicleId(vehicleId)) return <NotFoundPage />;
  return <ExplorerLoader key={vehicleId} vehicleId={vehicleId} />;
}

function ExplorerLoader({ vehicleId }: { vehicleId: string }) {
  const { state, retry } = useVehiclePackage(vehicleId);
  if (state.status !== "ready") return <PackagePending failed={state.status === "error"} onRetry={retry} />;
  if (state.result.status !== "ok") return <PackageProblem result={state.result} />;
  return <Explorer result={state.result} />;
}

/** Loading and error states of a package read from the catalog API. */
function PackagePending({ failed, onRetry }: { failed: boolean; onRetry: () => void }) {
  const { t } = useTranslation();
  const title = failed ? t("explore.error.title") : t("explore.eyebrow");
  return (
    <section
      aria-labelledby="explore-pending-title"
      className="mx-auto max-w-3xl"
      data-testid={failed ? "explore-error" : "explore-loading"}
    >
      <title>{`${title} · ${t("app.titleSuffix")}`}</title>
      <h1 id="explore-pending-title" className={failed ? "text-4xl font-black uppercase" : "sr-only"}>
        {title}
      </h1>
      {failed ? (
        <>
          <p role="alert" className="mt-4 text-muted">
            {t("explore.error.description")}
          </p>
          <button type="button" className={buttonClasses("outline", "mt-6")} onClick={onRetry}>
            {t("explore.error.retry")}
          </button>
          <p>
            <Link to="/garage" className={LINK}>
              {t("explore.backToGarage")}
            </Link>
          </p>
        </>
      ) : (
        <p role="status" className="font-mono text-sm text-muted">
          {t("explore.loading")}
        </p>
      )}
    </section>
  );
}
