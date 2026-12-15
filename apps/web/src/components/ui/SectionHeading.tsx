import type { ReactNode } from "react";
import { cx } from "./cx.js";

export type SectionHeadingLevel = 2 | 3 | 4;

const TAGS = { 2: "h2", 3: "h3", 4: "h4" } as const;

const TITLE_CLASSES: Record<SectionHeadingLevel, string> = {
  2: "type-headline",
  3: "text-title font-bold",
  4: "text-lead font-bold",
};

export interface SectionHeadingProps {
  title: ReactNode;
  /** Heading level (h1 is reserved for the page title). Default 2. */
  level?: SectionHeadingLevel;
  /** Small mono label shown above the title (e.g. "01 · Engine"). */
  eyebrow?: ReactNode;
  description?: ReactNode;
  /** id of the heading element, for aria-labelledby on the section. */
  id?: string;
  className?: string;
}

/** Editorial section heading: hairline rule, optional eyebrow, title and lead text. */
export function SectionHeading({ title, level = 2, eyebrow, description, id, className }: SectionHeadingProps) {
  const Tag = TAGS[level];
  return (
    <div className={cx("border-t border-hairline pt-block", className)}>
      {eyebrow ? <p className="type-eyebrow text-accent">{eyebrow}</p> : null}
      <Tag id={id} className={cx(TITLE_CLASSES[level], "text-paper", eyebrow ? "mt-3" : undefined)}>
        {title}
      </Tag>
      {description ? (
        <p className="mt-4 max-w-(--container-measure) text-lead text-muted">{description}</p>
      ) : null}
    </div>
  );
}
