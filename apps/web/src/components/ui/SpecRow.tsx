import type { ReactNode } from "react";
import { StatusBadge, type VerificationStatus } from "./StatusBadge.js";
import { StatusTooltip } from "./StatusTooltip.js";
import { cx } from "./cx.js";

export interface SpecSource {
  /** Human-readable citation (title, publisher, year…). */
  label: string;
  /** Optional link; only absolute http(s) URLs are rendered as links. */
  href?: string;
}

export interface SpecRowLabels {
  source: string;
  noSource: string;
  notAvailable: string;
  verified: string;
  unverified: string;
}

export const DEFAULT_SPEC_ROW_LABELS: SpecRowLabels = {
  source: "Source",
  noSource: "No source cited",
  notAvailable: "Not available",
  verified: "Verified",
  unverified: "Not verified",
};

export interface SpecRowProps {
  label: string;
  /** Value; null means unknown/not published (shown as an em dash). */
  value: string | number | null;
  unit?: string;
  status: VerificationStatus;
  source?: SpecSource;
  /** BCP 47 locale for number formatting (default "en"). */
  locale?: string;
  labels?: Partial<SpecRowLabels>;
  /**
   * Explanation of the "unverified" status. When given, an unverified badge becomes a
   * focusable trigger with an accessible tooltip (StatusTooltip).
   */
  statusHint?: string;
}

/**
 * Project rule: nothing is shown as verified without a cited source.
 * A "verified" status without a source is displayed as "unverified".
 */
export function effectiveStatus(status: VerificationStatus, source?: SpecSource): VerificationStatus {
  return status === "verified" && source !== undefined && source.label.trim().length > 0
    ? "verified"
    : "unverified";
}

/** Returns the URL if it is an absolute http(s) URL without credentials, otherwise undefined. */
export function safeExternalHref(href: string | undefined): string | undefined {
  if (href === undefined) return undefined;
  try {
    const url = new URL(href);
    if ((url.protocol === "https:" || url.protocol === "http:") && url.username === "" && url.password === "") {
      return url.href;
    }
  } catch {
    // Relative or malformed URL: rendered as plain text.
  }
  return undefined;
}

export function formatSpecValue(value: string | number, locale = "en"): string {
  if (typeof value === "number") {
    return Number.isFinite(value) ? new Intl.NumberFormat(locale).format(value) : "";
  }
  return value;
}

/** Description list wrapping SpecRow items (SpecRow renders dt/dd pairs). */
export function SpecList({ children, className }: { children: ReactNode; className?: string }) {
  return <dl className={cx("border-t border-hairline", className)}>{children}</dl>;
}

/** One technical specification: label, value with unit, verification status and source. Use inside SpecList. */
export function SpecRow({ label, value, unit, status, source, locale = "en", labels, statusHint }: SpecRowProps) {
  const text = { ...DEFAULT_SPEC_ROW_LABELS, ...labels };
  const shownStatus = effectiveStatus(status, source);
  const href = safeExternalHref(source?.href);
  const formatted = value === null ? "" : formatSpecValue(value, locale);

  return (
    <div className="grid grid-cols-1 gap-x-gutter gap-y-1 border-b border-hairline py-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
      <dt className="type-eyebrow text-muted">{label}</dt>
      <dd className="flex flex-col gap-1">
        <span className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          {formatted === "" ? (
            <span className="type-data text-paper">
              <span aria-hidden="true">—</span>
              <span className="sr-only">{text.notAvailable}</span>
            </span>
          ) : (
            <span className="font-mono text-body text-paper tabular-nums slashed-zero">
              {formatted}
              {unit ? <span className="text-muted">{" "}{unit}</span> : null}
            </span>
          )}
          {shownStatus === "unverified" && statusHint ? (
            <StatusTooltip status={shownStatus} label={text.unverified} hint={statusHint} />
          ) : (
            <StatusBadge status={shownStatus} label={shownStatus === "verified" ? text.verified : text.unverified} />
          )}
        </span>
        <span className="type-data text-muted">
          {source ? (
            <>
              {text.source}:{" "}
              {href ? (
                <a href={href} rel="noopener noreferrer" className="rounded-sm text-paper underline underline-offset-4 hover:text-accent">
                  {source.label}
                </a>
              ) : (
                <cite className="not-italic">{source.label}</cite>
              )}
            </>
          ) : (
            text.noSource
          )}
        </span>
      </dd>
    </div>
  );
}
