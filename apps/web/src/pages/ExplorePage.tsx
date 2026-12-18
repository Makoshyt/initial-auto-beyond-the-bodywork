/**
 * 3D explorer route `/explore/:vehicleId` (F2, F3, F9).
 *
 * 1. Loads the vehicle package (static import of the example at this stage), validates
 *    it with the IVF validator and derives its capabilities (vehiclePackages.ts).
 * 2. Shows the viewer full height with a minimal toolbar: only the modes the package
 *    supports, plus the actions it declares (exploded view, hide body, hood, doors,
 *    restore) and the component list for selection/isolation.
 * 3. The "demonstration geometry" label is rendered by this page and stays visible
 *    in every state (viewer, loading, no WebGL).
 * 4. Unknown vehicles and invalid packages get a friendly message instead of a crash.
 *
 * three.js is reached only through LazyViewer (dynamic import), and only when WebGL
 * is available; without it the page keeps the component list and controls.
 */
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router-dom";
import { ArticulationControls } from "../features/explorer/ArticulationControls";
import { ComponentList } from "../features/explorer/ComponentList";
import { localizeText } from "../features/explorer/localize";
import { ModeToolbar } from "../features/explorer/ModeToolbar";
import { useExplorerStore } from "../features/explorer/store";
import {
  loadVehiclePackage,
  MAX_DISPLAYED_ERRORS,
  type VehiclePackageResult,
} from "../features/explorer/vehiclePackages";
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

function NoWebGL() {
  const { t } = useTranslation();
  return (
    <div
      role="status"
      className="flex h-full min-h-[320px] w-full flex-col items-center justify-center gap-2 bg-carbon p-6 text-center"
      data-testid="explore-no-webgl"
    >
      <p className="max-w-sm font-semibold text-editorial">{t("explore.noWebgl.title")}</p>
      <p className="max-w-sm text-sm text-editorial/80">{t("explore.noWebgl.description")}</p>
    </div>
  );
}

function Explorer({ result }: { result: Extract<VehiclePackageResult, { status: "ok" }> }) {
  const { t, i18n } = useTranslation();
  const language = i18n.resolvedLanguage ?? i18n.language;
  const { manifest, capabilities, assetPath, vehicleId } = result;
  const [webgl] = useState(() => detectWebGL());
  const setMode = useExplorerStore((s) => s.setMode);
  const reset = useExplorerStore((s) => s.reset);

  // Fresh explorer state per vehicle; start in the first supported mode.
  useEffect(() => {
    reset();
    const first = capabilities.modes[0];
    if (first) setMode(first);
    return () => reset();
  }, [vehicleId, capabilities, reset, setMode]);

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
        <div className="relative flex-1">
          {webgl ? (
            <LazyViewer
              assetPath={assetPath}
              cameras={manifest.cameras}
              systems={manifest.systems}
              components={manifest.components}
              showDemoLabel={false}
              className="absolute inset-0"
            />
          ) : (
            <NoWebGL />
          )}
        </div>
        <div className="pointer-events-none absolute inset-x-0 bottom-3 flex justify-center px-3">
          <ModeToolbar modes={capabilities.modes} className="pointer-events-auto" />
        </div>
        <PartPanel systems={manifest.systems} components={manifest.components} references={manifest.references} />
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
        </header>
        <ArticulationControls systems={manifest.systems} components={manifest.components} />
        <ComponentList systems={manifest.systems} components={manifest.components} />
      </aside>
    </section>
  );
}

export default function ExplorePage() {
  const { vehicleId } = useParams();
  const valid = isValidVehicleId(vehicleId);
  const result = useMemo(() => (valid ? loadVehiclePackage(vehicleId) : null), [valid, vehicleId]);

  if (!result) return <NotFoundPage />;
  if (result.status !== "ok") return <PackageProblem result={result} />;
  return <Explorer key={result.vehicleId} result={result} />;
}
