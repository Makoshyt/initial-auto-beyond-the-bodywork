/**
 * Explorer experience without WebGL (F9).
 *
 * Shown instead of the 3D viewer when the browser has no WebGL, when the WebGL context
 * fails, or when the user picks "Lite mode". It offers:
 * - a status message explaining why (and, when it makes sense, a way back to 3D);
 * - the static vector illustration of the demonstration vehicle (no three.js, no
 *   network request, same art as the landing hero);
 * - the navigable component list grouped by system, listing EVERY declared component.
 *
 * Selecting a component writes the shared explorer store, so the same PartPanel that
 * serves the 3D view opens with the educational content. No Three.js import.
 */
import { useId } from "react";
import { useTranslation } from "react-i18next";
import { buttonClasses } from "../../components/ui/Button";
import { HeroIllustration } from "../../components/hero/HeroIllustration";
import { ComponentList, type ComponentListProps } from "./ComponentList";
import type { FallbackReason } from "./renderMode";

export interface ExplorerFallbackProps {
  reason: FallbackReason;
  systems: ComponentListProps["systems"];
  components: ComponentListProps["components"];
  /** Context loss: try mounting the 3D viewer again. */
  onRetry?: (() => void) | undefined;
  /** Lite mode: turn the 3D viewer back on. */
  onExitLite?: (() => void) | undefined;
  className?: string | undefined;
}

const MESSAGE_KEY: Record<FallbackReason, string> = {
  unsupported: "explore.fallback.unsupported",
  "context-lost": "explore.fallback.contextLost",
  lite: "explore.fallback.lite",
};

export function ExplorerFallback({ reason, systems, components, onRetry, onExitLite, className }: ExplorerFallbackProps) {
  const { t } = useTranslation();
  const headingId = useId();
  const key = MESSAGE_KEY[reason];
  const action =
    reason === "context-lost" && onRetry
      ? { label: t("explore.fallback.contextLost.retry"), onClick: onRetry }
      : reason === "lite" && onExitLite
        ? { label: t("explore.fallback.lite.exit"), onClick: onExitLite }
        : null;

  return (
    <section
      aria-label={t("explore.fallback.label")}
      className={["flex flex-col gap-6 px-5 pb-24 pt-14", className].filter(Boolean).join(" ")}
      data-testid="explorer-fallback"
      data-reason={reason}
    >
      <div className="flex flex-col gap-3">
        <div role="status" data-testid="explore-no-webgl" className="flex flex-col gap-1">
          <h2 id={headingId} className="font-semibold text-editorial">
            {t(`${key}.title`)}
          </h2>
          <p className="max-w-prose text-sm text-editorial/80">{t(`${key}.description`)}</p>
        </div>
        {action ? (
          <div>
            <button type="button" className={buttonClasses("outline", "px-4 py-2")} onClick={action.onClick}>
              {action.label}
            </button>
          </div>
        ) : null}
      </div>

      <figure className="flex flex-col gap-2" data-testid="explorer-fallback-illustration">
        <HeroIllustration className="w-full" />
        <figcaption className="text-xs text-muted">{t("explore.fallback.illustrationCaption")}</figcaption>
      </figure>

      <ComponentList systems={systems} components={components} includeAll showIsolation={false} />
    </section>
  );
}

export default ExplorerFallback;
