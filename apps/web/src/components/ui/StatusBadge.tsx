import { cx } from "./cx.js";

/** Verification status of a technical value or educational text. */
export type VerificationStatus = "verified" | "unverified";

export const STATUS_LABELS: Record<VerificationStatus, string> = {
  verified: "Verified",
  unverified: "Not verified",
};

export interface StatusBadgeProps {
  status: VerificationStatus;
  /** Translated text; defaults to the English label. */
  label?: string;
  className?: string;
}

/**
 * Text badge for the verification status. The status is always written out
 * (and marked by a different glyph), so it never relies on color alone.
 */
export function StatusBadge({ status, label = STATUS_LABELS[status], className }: StatusBadgeProps) {
  return (
    <span
      data-status={status}
      className={cx(
        "inline-flex items-center gap-1.5 rounded-sm border px-2 py-0.5 type-data uppercase whitespace-nowrap",
        status === "verified" ? "border-muted text-paper" : "border-accent text-accent",
        className,
      )}
    >
      <svg aria-hidden="true" focusable="false" viewBox="0 0 10 10" width="10" height="10" className="shrink-0">
        {status === "verified" ? (
          <path d="M1.5 5.2 4 7.5 8.5 2.5" fill="none" stroke="currentColor" strokeWidth="1.6" />
        ) : (
          <circle cx="5" cy="5" r="3.8" fill="none" stroke="currentColor" strokeWidth="1.4" strokeDasharray="1.8 1.2" />
        )}
      </svg>
      {label}
    </span>
  );
}
