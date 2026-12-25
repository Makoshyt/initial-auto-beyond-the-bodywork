/**
 * Keyboard-accessible list of the package components, outside the canvas (F2, F9).
 *
 * Every component the package declares as selectable gets a toggle button
 * (aria-pressed) grouped by system; components that declare `isolate` also get an
 * isolate toggle. Esc inside the list clears the selection. State lives in the
 * explorer store (shared with the 3D viewer), so the list works with or without
 * WebGL. No Three.js import.
 */
import { type KeyboardEvent, useId, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { buttonClasses } from "../../components/ui/Button";
import { type CapabilitySource, getCapabilities } from "./capabilities";
import { type LocalizedTextLike, localizeText } from "./localize";
import { isClearSelectionKey } from "./selection";
import { useExplorerStore } from "./store";

type ListComponent = NonNullable<CapabilitySource["components"]>[number] & { name: LocalizedTextLike };
type ListSystem = NonNullable<CapabilitySource["systems"]>[number] & { name: LocalizedTextLike };

export interface ComponentListProps {
  systems: ReadonlyArray<ListSystem>;
  components: ReadonlyArray<ListComponent>;
  className?: string | undefined;
  /**
   * List every declared component, not only the ones declaring `select` (used by the
   * non-WebGL fallback so all the educational content stays reachable).
   */
  includeAll?: boolean | undefined;
  /** Show the isolate toggles (default true; meaningless without the 3D view). */
  showIsolation?: boolean | undefined;
  /** Systems listed first (the ones the current mode is about); the rest keep their order. */
  leadSystemIds?: ReadonlySet<string> | undefined;
}

interface Group {
  systemId: string;
  title: string;
  items: Array<{ id: string; name: string; isolatable: boolean }>;
}

const ITEM =
  "flex min-h-11 w-full items-center rounded-sm border px-3 py-2 text-left text-sm transition-colors";

export function ComponentList({
  systems,
  components,
  className,
  includeAll = false,
  showIsolation = true,
  leadSystemIds,
}: ComponentListProps) {
  const { t, i18n } = useTranslation();
  const language = i18n.resolvedLanguage ?? i18n.language;
  const headingId = useId();
  const selectedId = useExplorerStore((s) => s.selectedId);
  const isolatedIds = useExplorerStore((s) => s.isolatedIds);
  const select = useExplorerStore((s) => s.select);
  const toggleIsolated = useExplorerStore((s) => s.toggleIsolated);
  const clearIsolation = useExplorerStore((s) => s.clearIsolation);

  const groups = useMemo<Group[]>(() => {
    const caps = getCapabilities({ systems, components });
    const selectable = new Set(caps.selectableIds);
    const isolatable = new Set(caps.isolatableIds);
    const seen = new Set<string>();
    const bySystem = new Map<string, Group>();
    for (const system of systems) {
      if (!bySystem.has(system.id)) {
        bySystem.set(system.id, { systemId: system.id, title: localizeText(system.name, language) || system.id, items: [] });
      }
    }
    for (const component of components) {
      if ((!includeAll && !selectable.has(component.id)) || seen.has(component.id)) continue;
      seen.add(component.id);
      bySystem.get(component.system)?.items.push({
        id: component.id,
        name: localizeText(component.name, language) || component.id,
        isolatable: showIsolation && isolatable.has(component.id),
      });
    }
    const rank = (group: Group) => (leadSystemIds?.has(group.systemId) ? 0 : 1);
    return [...bySystem.values()].filter((group) => group.items.length > 0).sort((a, b) => rank(a) - rank(b));
  }, [systems, components, language, includeAll, showIsolation, leadSystemIds]);

  const names = useMemo(() => new Map(groups.flatMap((g) => g.items.map((i) => [i.id, i.name] as const))), [groups]);
  const selectedName = selectedId ? names.get(selectedId) : undefined;

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (isClearSelectionKey(event) && selectedId !== null) {
      event.preventDefault();
      select(null);
    }
  };

  return (
    <nav
      aria-labelledby={headingId}
      onKeyDown={onKeyDown}
      className={["flex flex-col gap-4", className].filter(Boolean).join(" ")}
      data-testid="component-list"
    >
      <h2 id={headingId} className="font-mono text-xs uppercase tracking-[0.2em] text-muted">
        {t("explore.parts.title")}
      </h2>
      <p aria-live="polite" className="text-sm text-paper">
        {selectedName ? t("explore.parts.selected", { name: selectedName }) : t("explore.parts.none")}
      </p>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className={buttonClasses("outline", "px-3 py-2")}
          disabled={selectedId === null}
          onClick={() => select(null)}
        >
          {t("explore.parts.clearSelection")}
        </button>
        {showIsolation && isolatedIds.length > 0 ? (
          <button type="button" className={buttonClasses("outline", "px-3 py-2")} onClick={clearIsolation}>
            {t("explore.parts.showAll")}
          </button>
        ) : null}
      </div>
      <p className="text-xs text-muted">{t("explore.parts.escHint")}</p>
      {groups.map((group) => (
        <section key={group.systemId} aria-labelledby={`${headingId}-${group.systemId}`}>
          <h3 id={`${headingId}-${group.systemId}`} className="mb-2 text-sm font-bold uppercase tracking-[0.1em]">
            {group.title}
          </h3>
          <ul className="flex flex-col gap-1">
            {group.items.map((item) => {
              const selected = item.id === selectedId;
              const isolated = isolatedIds.includes(item.id);
              return (
                <li key={item.id} className="flex gap-1">
                  <button
                    type="button"
                    aria-pressed={selected}
                    data-component-id={item.id}
                    className={[
                      ITEM,
                      selected ? "border-accent text-accent" : "border-hairline text-paper hover:border-muted",
                    ].join(" ")}
                    onClick={() => select(selected ? null : item.id)}
                  >
                    {item.name}
                  </button>
                  {item.isolatable ? (
                    <button
                      type="button"
                      aria-pressed={isolated}
                      aria-label={t("explore.parts.isolate", { name: item.name })}
                      title={t("explore.parts.isolate", { name: item.name })}
                      className={[
                        "min-h-11 shrink-0 rounded-sm border px-3 font-mono text-[11px] uppercase tracking-[0.15em]",
                        isolated ? "border-accent text-accent" : "border-hairline text-muted hover:border-muted",
                      ].join(" ")}
                      onClick={() => toggleIsolated(item.id)}
                    >
                      {t("explore.parts.isolateShort")}
                    </button>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </nav>
  );
}

export default ComponentList;
