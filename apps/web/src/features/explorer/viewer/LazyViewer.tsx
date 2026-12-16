/**
 * On-demand entry point of the 3D viewer. This module has NO static import of
 * three.js / React Three Fiber / drei: the viewer chunk is fetched only when
 * <LazyViewer> is rendered (the landing never reaches it — see tests/landing-page.test.ts).
 */
import { lazy, Suspense } from "react";
import { useTranslation } from "react-i18next";
import type { ViewerProps } from "./Viewer";

const Viewer = lazy(() => import("./Viewer"));

export type { ViewerProps };

export function ViewerLoading() {
  const { t } = useTranslation();
  return (
    <div
      role="status"
      className="flex h-full min-h-[320px] w-full items-center justify-center bg-carbon font-mono text-xs uppercase tracking-[0.2em] text-muted"
    >
      {t("explore.viewer.loading")}
    </div>
  );
}

export function LazyViewer(props: ViewerProps) {
  return (
    <Suspense fallback={<ViewerLoading />}>
      <Viewer {...props} />
    </Suspense>
  );
}

export default LazyViewer;
