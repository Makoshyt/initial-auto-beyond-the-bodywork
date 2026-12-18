/**
 * Contextual part panel (F4): side panel on desktop, draggable bottom sheet on mobile.
 *
 * - Opens when a component is selected (3D view, component list or a relation link)
 *   and shows its name, function, description, mechanical relations and failure
 *   symptoms, each with its cited reference and verification status. Content without
 *   a resolvable source is flagged "not verified" (partDetails.ts).
 * - Relations whose target is selectable are buttons that select the related part.
 * - Focus: on open it moves to the panel title; on close (Esc, close button, swipe
 *   down) it returns to the element that had it before opening. Esc closes.
 * - Desktop width never exceeds 35% of the viewport (`lg:max-w-[35vw]`).
 * - Works without WebGL: state lives in the explorer store. No Three.js import.
 */
import {
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import { buttonClasses } from "../../components/ui/Button";
import { StatusBadge } from "../../components/ui/StatusBadge";
import { getCapabilities } from "../explorer/capabilities";
import { isClearSelectionKey } from "../explorer/selection";
import { useExplorerStore } from "../explorer/store";
import type { NumberedReference } from "../vehicle/technicalSheet";
import {
  clampSheetFraction,
  dragSheet,
  PANEL_MAX_VIEWPORT_FRACTION,
  SHEET_SNAPS,
  type SheetSnap,
  settleSheet,
} from "./bottomSheet";
import { buildPartDetails, type PartSource } from "./partDetails";

export interface PartPanelProps extends PartSource {
  className?: string | undefined;
  /**
   * Treat every declared component as selectable from a relation link (non-WebGL
   * fallback, whose list shows all components). Default: only those declaring `select`.
   */
  allSelectable?: boolean | undefined;
}

/**
 * Desktop width cap = PANEL_MAX_VIEWPORT_FRACTION (35vw). Written literally so the
 * Tailwind scanner generates it; a test keeps it in sync with the constant.
 */
export const DESKTOP_MAX_WIDTH_CLASS = "lg:max-w-[35vw]";
export const PANEL_MAX_WIDTH_PERCENT = Math.round(PANEL_MAX_VIEWPORT_FRACTION * 100);

const ROOT = [
  "fixed inset-x-0 bottom-0 z-30 flex h-(--sheet-height) flex-col border-t border-hairline bg-panel text-paper",
  "rounded-t-md motion-safe:transition-[height] motion-safe:duration-200",
  "lg:absolute lg:inset-y-0 lg:left-auto lg:right-0 lg:z-20 lg:h-auto lg:w-[26rem]",
  "lg:rounded-none lg:border-l lg:border-t-0",
].join(" ");

const DRAG_CLICK_TOLERANCE_PX = 6;

function Reference({ reference }: { reference: NumberedReference | undefined }) {
  const { t } = useTranslation();
  if (!reference) return <span className="text-xs text-muted">{t("explore.panel.noSource")}</span>;
  return (
    <a href={`#part-${reference.anchor}`} className="text-xs text-accent underline" title={reference.citation}>
      {reference.shortLabel}
    </a>
  );
}

function Status({ status }: { status: "verified" | "unverified" }) {
  const { t } = useTranslation();
  return <StatusBadge status={status} label={t(`explore.panel.status.${status}`)} />;
}

interface DragState {
  pointerId: number;
  startY: number;
  startFraction: number;
  lastY: number;
  lastTime: number;
  velocity: number;
  moved: boolean;
}

function viewportHeight(): number {
  return typeof window === "undefined" ? 0 : window.innerHeight;
}

export function PartPanel({ systems, components, references, className, allSelectable = false }: PartPanelProps) {
  const { t, i18n } = useTranslation();
  const language = i18n.resolvedLanguage ?? i18n.language;
  const titleId = useId();
  const selectedId = useExplorerStore((s) => s.selectedId);
  const select = useExplorerStore((s) => s.select);

  const selectableIds = useMemo(
    () => (allSelectable ? components.map((c) => c.id) : getCapabilities({ systems, components }).selectableIds),
    [systems, components, allSelectable],
  );
  const details = useMemo(
    () => buildPartDetails({ systems, components, references }, selectedId, language, selectableIds),
    [systems, components, references, selectedId, language, selectableIds],
  );
  const open = details !== null;

  const [snap, setSnap] = useState<SheetSnap>("peek");
  const [dragFraction, setDragFraction] = useState<number | null>(null);
  const drag = useRef<DragState | null>(null);
  const suppressClick = useRef(false);

  const titleRef = useRef<HTMLHeadingElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);
  const wasOpen = useRef(false);
  const focusOnChange = useRef(false);
  const shownId = details?.id ?? null;

  // Focus management: title on open (and after following a relation), previous element on close.
  useEffect(() => {
    if (open && !wasOpen.current) {
      const active = document.activeElement;
      returnFocus.current =
        active instanceof HTMLElement && active !== document.body && !panelRef.current?.contains(active) ? active : null;
      setSnap("peek");
      setDragFraction(null);
      drag.current = null;
      suppressClick.current = false;
      titleRef.current?.focus();
    } else if (open && focusOnChange.current) {
      titleRef.current?.focus();
    } else if (!open && wasOpen.current) {
      const target = returnFocus.current;
      returnFocus.current = null;
      const active = document.activeElement;
      if (target?.isConnected && (active === null || active === document.body)) target.focus();
    }
    focusOnChange.current = false;
    wasOpen.current = open;
  }, [open, shownId]);

  if (!details) return null;

  const close = () => select(null);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (isClearSelectionKey(event)) {
      event.preventDefault();
      event.stopPropagation();
      close();
    }
  };

  const followRelation = (targetId: string) => {
    focusOnChange.current = true;
    select(targetId);
  };

  const fraction = dragFraction ?? SHEET_SNAPS[snap];

  const onHandlePointerDown = (event: PointerEvent<HTMLButtonElement>) => {
    if (event.button !== undefined && event.button !== 0) return;
    suppressClick.current = false;
    drag.current = {
      pointerId: event.pointerId,
      startY: event.clientY,
      startFraction: fraction,
      lastY: event.clientY,
      lastTime: event.timeStamp,
      velocity: 0,
      moved: false,
    };
    try {
      event.currentTarget.setPointerCapture?.(event.pointerId);
    } catch {
      /* pointer capture is optional */
    }
  };

  const onHandlePointerMove = (event: PointerEvent<HTMLButtonElement>) => {
    const state = drag.current;
    if (!state || state.pointerId !== event.pointerId) return;
    const height = viewportHeight();
    const dt = (event.timeStamp - state.lastTime) / 1000;
    if (dt > 0 && height > 0) state.velocity = -(event.clientY - state.lastY) / height / dt;
    state.lastY = event.clientY;
    state.lastTime = event.timeStamp;
    if (Math.abs(event.clientY - state.startY) > DRAG_CLICK_TOLERANCE_PX) state.moved = true;
    if (state.moved) setDragFraction(dragSheet(state.startFraction, event.clientY - state.startY, height));
  };

  const endDrag = (event: PointerEvent<HTMLButtonElement>, cancelled: boolean) => {
    const state = drag.current;
    if (!state || state.pointerId !== event.pointerId) return;
    drag.current = null;
    if (!state.moved) return;
    suppressClick.current = true;
    const current = clampSheetFraction(dragSheet(state.startFraction, event.clientY - state.startY, viewportHeight()));
    setDragFraction(null);
    if (cancelled) return;
    const settled = settleSheet(current, state.velocity);
    if (settled === "closed") close();
    else setSnap(settled);
  };

  const onHandleClick = () => {
    if (suppressClick.current) {
      suppressClick.current = false;
      return;
    }
    setSnap((s) => (s === "full" ? "peek" : "full"));
  };

  const onHandleKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === "ArrowUp") {
      event.preventDefault();
      setSnap("full");
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      setSnap("peek");
    }
  };

  const style = { "--sheet-height": `${(fraction * 100).toFixed(2)}dvh` } as CSSProperties;
  const expanded = snap === "full";

  return (
    <div
      ref={panelRef}
      role="dialog"
      aria-modal="false"
      aria-labelledby={titleId}
      onKeyDown={onKeyDown}
      style={style}
      className={[ROOT, DESKTOP_MAX_WIDTH_CLASS, className].filter(Boolean).join(" ")}
      data-testid="part-panel"
      data-component-id={details.id}
      data-sheet-snap={snap}
    >
      <div className="flex justify-center pt-1 lg:hidden">
        <button
          type="button"
          aria-label={t(expanded ? "explore.panel.collapse" : "explore.panel.expand")}
          aria-expanded={expanded}
          title={t("explore.panel.dragHint")}
          className="flex min-h-11 w-full touch-none items-center justify-center"
          onPointerDown={onHandlePointerDown}
          onPointerMove={onHandlePointerMove}
          onPointerUp={(e) => endDrag(e, false)}
          onPointerCancel={(e) => endDrag(e, true)}
          onClick={onHandleClick}
          onKeyDown={onHandleKeyDown}
          data-testid="part-panel-handle"
        >
          <span aria-hidden="true" className="h-1 w-12 rounded-full bg-muted" />
        </button>
      </div>

      <header className="flex items-start gap-3 border-b border-hairline px-5 pb-4 pt-2 lg:pt-5">
        <div className="min-w-0 flex-1">
          <p className="font-mono text-xs uppercase tracking-[0.2em] text-muted">{details.systemName}</p>
          <h2 id={titleId} ref={titleRef} tabIndex={-1} className="mt-1 text-xl font-black uppercase">
            {details.name}
          </h2>
          <div className="mt-2">
            <Status status={details.status} />
          </div>
        </div>
        <button
          type="button"
          aria-label={t("explore.panel.close")}
          title={t("explore.panel.close")}
          className={buttonClasses("icon", "shrink-0")}
          onClick={close}
        >
          <svg aria-hidden="true" focusable="false" viewBox="0 0 16 16" width="16" height="16">
            <path d="M3 3l10 10M13 3 3 13" stroke="currentColor" strokeWidth="1.6" fill="none" />
          </svg>
        </button>
      </header>

      <div className="flex flex-1 flex-col gap-6 overflow-y-auto px-5 py-5 text-sm">
        <section aria-labelledby={`${titleId}-function`}>
          <h3 id={`${titleId}-function`} className="font-mono text-xs uppercase tracking-[0.2em] text-muted">
            {t("explore.panel.function")}
          </h3>
          <p className="mt-1">{details.function}</p>
        </section>

        <section aria-labelledby={`${titleId}-description`}>
          <h3 id={`${titleId}-description`} className="font-mono text-xs uppercase tracking-[0.2em] text-muted">
            {t("explore.panel.description")}
          </h3>
          <p className="mt-1">{details.description}</p>
          <p className="mt-2 flex flex-wrap items-center gap-2" data-testid="part-panel-sources">
            <span className="text-xs text-muted">{t("explore.panel.source")}:</span>
            {details.references.length > 0 ? (
              details.references.map((reference) => <Reference key={reference.id} reference={reference} />)
            ) : (
              <Reference reference={undefined} />
            )}
          </p>
        </section>

        <section aria-labelledby={`${titleId}-relations`} data-testid="part-panel-relations">
          <h3 id={`${titleId}-relations`} className="font-mono text-xs uppercase tracking-[0.2em] text-muted">
            {t("explore.panel.relations")}
          </h3>
          {details.relations.length === 0 ? (
            <p className="mt-1 text-muted">{t("explore.panel.noRelations")}</p>
          ) : (
            <ul className="mt-2 flex flex-col gap-3">
              {details.relations.map((relation, index) => (
                <li key={`${relation.type}-${relation.targetId}-${index}`} className="flex flex-col gap-1">
                  <p>
                    <span className="text-muted">{t(`explore.panel.relationTypes.${relation.type}`)} </span>
                    {relation.selectable ? (
                      <button
                        type="button"
                        className="min-h-6 text-left font-semibold text-accent underline"
                        onClick={() => followRelation(relation.targetId)}
                        aria-label={t("explore.panel.selectRelated", { name: relation.targetName })}
                        data-relation-target={relation.targetId}
                      >
                        {relation.targetName}
                      </button>
                    ) : (
                      <span className="font-semibold">{relation.targetName}</span>
                    )}
                  </p>
                  {relation.description ? <p className="text-muted">{relation.description}</p> : null}
                  <p className="flex flex-wrap items-center gap-2">
                    <Status status={relation.status} />
                    <Reference reference={relation.reference} />
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section aria-labelledby={`${titleId}-symptoms`} data-testid="part-panel-symptoms">
          <h3 id={`${titleId}-symptoms`} className="font-mono text-xs uppercase tracking-[0.2em] text-muted">
            {t("explore.panel.symptoms")}
          </h3>
          {details.symptoms.length === 0 ? (
            <p className="mt-1 text-muted">{t("explore.panel.noSymptoms")}</p>
          ) : (
            <ul className="mt-2 flex flex-col gap-3">
              {details.symptoms.map((symptom, index) => (
                <li key={index} className="flex flex-col gap-1">
                  <p>{symptom.description}</p>
                  <p className="flex flex-wrap items-center gap-2">
                    <Status status={symptom.status} />
                    <Reference reference={symptom.reference} />
                  </p>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-3 text-xs text-muted">{t("explore.panel.symptomsDisclaimer")}</p>
        </section>

        {details.citedReferences.length > 0 ? (
          <section aria-labelledby={`${titleId}-references`}>
            <h3 id={`${titleId}-references`} className="font-mono text-xs uppercase tracking-[0.2em] text-muted">
              {t("explore.panel.references")}
            </h3>
            <ol className="mt-2 flex flex-col gap-2 text-xs">
              {details.citedReferences.map((reference) => (
                <li key={reference.id} id={`part-${reference.anchor}`} tabIndex={-1}>
                  <span className="font-mono">[{reference.number}]</span> {reference.citation}
                </li>
              ))}
            </ol>
          </section>
        ) : null}

        <p className="text-xs text-muted">{t("explore.panel.escHint")}</p>
      </div>
    </div>
  );
}

export default PartPanel;
