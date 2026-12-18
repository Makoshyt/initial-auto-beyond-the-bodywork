import { type KeyboardEvent, useId, useState } from "react";
import { StatusBadge, type VerificationStatus } from "./StatusBadge.js";
import { cx } from "./cx.js";

export interface StatusTooltipProps {
  status: VerificationStatus;
  /** Translated badge text ("Not verified"). */
  label: string;
  /** Translated explanation of the status, exposed as the accessible description. */
  hint: string;
  className?: string;
}

/**
 * Status badge with an accessible tooltip (WAI-ARIA tooltip pattern).
 *
 * - The trigger is a real button, so it is reachable by keyboard and touch.
 * - The tooltip text is always in the DOM and linked with aria-describedby, so screen
 *   readers announce it even when it is visually hidden.
 * - It opens on hover, focus or tap and closes on blur, mouse leave or Escape
 *   (WCAG 1.4.13: dismissible, hoverable, persistent).
 */
export function StatusTooltip({ status, label, hint, className }: StatusTooltipProps) {
  const id = useId();
  const [open, setOpen] = useState(false);

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === "Escape" && open) {
      event.stopPropagation();
      setOpen(false);
    }
  };

  return (
    <span
      className={cx("relative inline-flex", className)}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        type="button"
        aria-describedby={id}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        // Opens only: a mouse click already opened it on hover/focus, so toggling would close it.
        onClick={() => setOpen(true)}
        onKeyDown={onKeyDown}
        className="inline-flex cursor-help rounded-sm"
      >
        <StatusBadge status={status} label={label} />
      </button>
      <span
        role="tooltip"
        id={id}
        data-state={open ? "open" : "closed"}
        className={
          open
            ? "absolute left-0 top-full z-20 mt-2 w-64 max-w-[80vw] rounded-sm border border-hairline bg-ink p-3 text-caption normal-case text-paper"
            : "sr-only"
        }
      >
        {hint}
      </span>
    </span>
  );
}
