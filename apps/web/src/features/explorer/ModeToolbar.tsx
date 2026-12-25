/**
 * Minimal mode toolbar (F3). Lists only the modes the package supports (derived by
 * `getCapabilities`), in `EXPLORER_MODES` order; nothing is rendered when the package
 * supports a single mode or none. Choosing a mode applies its whole view (modes.ts) and
 * drops any explicit camera, so the viewer moves to the preset of that mode. Choosing the
 * active mode again re-applies its view. No Three.js import.
 */
import { useTranslation } from "react-i18next";
import type { ExplorerCapabilities } from "./capabilities";
import { getModeView } from "./modes";
import { useExplorerStore } from "./store";

export interface ModeToolbarProps {
  capabilities: ExplorerCapabilities;
  className?: string | undefined;
}

export function ModeToolbar({ capabilities, className }: ModeToolbarProps) {
  const { t } = useTranslation();
  const mode = useExplorerStore((s) => s.mode);
  const applyView = useExplorerStore((s) => s.applyView);
  const { modes } = capabilities;

  if (modes.length < 2) return null;

  return (
    <div
      role="toolbar"
      aria-label={t("explore.modes.label")}
      className={["flex flex-wrap gap-1 rounded-sm border border-hairline bg-carbon/85 p-1", className]
        .filter(Boolean)
        .join(" ")}
      data-testid="mode-toolbar"
    >
      {modes.map((m) => {
        const active = m === mode;
        return (
          <button
            key={m}
            type="button"
            aria-pressed={active}
            data-mode={m}
            className={[
              "min-h-11 rounded-sm px-3 py-2 font-mono text-[11px] uppercase tracking-[0.15em] transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus",
              active ? "bg-accent text-ink" : "text-editorial hover:bg-editorial/10",
            ].join(" ")}
            onClick={() => applyView(getModeView(m, capabilities, useExplorerStore.getState().selectedId))}
          >
            {t(`explore.modes.${m}`)}
          </button>
        );
      })}
    </div>
  );
}

export default ModeToolbar;
