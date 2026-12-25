/**
 * "How it works" section: four-stroke cycle, valvetrain and the function of each engine
 * component, each with its status and numbered sources (view model in howItWorks.ts).
 *
 * - `page` (vehicle page): citations link to the reference list of the technical sheet.
 * - `panel` (explorer sidebar, with and without WebGL): the section carries its own list and
 *   is omitted when the package has nothing to explain.
 */
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import type { IvfStatus } from "../../../../../packages/ivf/src/index.js";
import { SectionHeading } from "../../components/ui/SectionHeading";
import { StatusBadge } from "../../components/ui/StatusBadge";
import type { NumberedReference } from "../vehicle/technicalSheet";
import { buildHowItWorks, type HowItWorksSource } from "./howItWorks";

export interface HowItWorksSectionProps {
  manifest: HowItWorksSource;
  variant: "page" | "panel";
}

const TITLE_ID = "how-it-works";
/** Keeps the anchors of the panel list apart from the ones of the part panel. */
const PANEL_ANCHOR_PREFIX = "how-";

function Sources({
  status,
  references,
  anchorPrefix,
}: {
  status: IvfStatus;
  references: NumberedReference[];
  anchorPrefix: string;
}) {
  const { t } = useTranslation();
  return (
    <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
      <StatusBadge status={status} label={t(`vehicle.status.${status}`)} />
      {references.length > 0 ? (
        <>
          <span>{t("vehicle.spec.source")}:</span>
          {references.map((reference) => (
            <a
              key={reference.id}
              href={`#${anchorPrefix}${reference.anchor}`}
              aria-label={reference.shortLabel}
              title={reference.citation}
              className="font-mono text-accent underline"
            >
              [{reference.number}]
            </a>
          ))}
        </>
      ) : (
        <span>{t("vehicle.spec.noSource")}</span>
      )}
    </p>
  );
}

export function HowItWorksSection({ manifest, variant }: HowItWorksSectionProps) {
  const { t, i18n } = useTranslation();
  const language = i18n.resolvedLanguage ?? i18n.language;
  const content = useMemo(() => buildHowItWorks(manifest, language), [manifest, language]);
  const page = variant === "page";
  if (!content && !page) return null;

  const anchorPrefix = page ? "" : PANEL_ANCHOR_PREFIX;
  const subheading = page ? "text-title font-bold text-paper" : "font-bold text-paper";

  return (
    <section aria-labelledby={TITLE_ID} className={page ? "mt-block" : "text-sm"} data-testid="how-it-works">
      {page ? (
        <SectionHeading
          id={TITLE_ID}
          eyebrow={t("howItWorks.eyebrow")}
          title={t("howItWorks.title")}
          description={t("howItWorks.description")}
        />
      ) : (
        <>
          <h2 id={TITLE_ID} className="font-mono text-xs uppercase tracking-[0.2em] text-muted">
            {t("howItWorks.title")}
          </h2>
          <p className="mt-2 text-xs text-muted">{t("howItWorks.description")}</p>
        </>
      )}

      {content ? (
        <div className={page ? "mt-6 flex max-w-(--container-measure) flex-col gap-8" : "mt-4 flex flex-col gap-6"}>
          {content.topics.map((topic) => (
            <div key={topic.id} data-topic={topic.id}>
              <h3 className={subheading}>{topic.title}</h3>
              {topic.paragraphs.map((paragraph, index) => (
                <p key={index} className="mt-2 text-paper">
                  {paragraph}
                </p>
              ))}
              {topic.strokes.length > 0 ? (
                <ol aria-label={t("howItWorks.strokesLabel")} className="mt-3 flex list-decimal flex-col gap-2 pl-6">
                  {topic.strokes.map((stroke) => (
                    <li key={stroke.id} className="text-paper">
                      <strong>{t(`explore.engine.strokes.${stroke.id}`)}.</strong> {stroke.text}
                    </li>
                  ))}
                </ol>
              ) : null}
              <Sources status={topic.status} references={topic.references} anchorPrefix={anchorPrefix} />
            </div>
          ))}

          {content.parts.length > 0 ? (
            <div data-testid="how-it-works-parts">
              <h3 className={subheading}>{t("howItWorks.parts")}</h3>
              <dl className="mt-3 border-t border-hairline">
                {content.parts.map((part) => (
                  <div key={part.ids.join(" ")} className="border-b border-hairline py-3">
                    <dt className="font-bold text-paper">{part.names.join(", ")}</dt>
                    <dd className="mt-1 text-paper">
                      <p>{part.function}</p>
                      <Sources status={part.status} references={part.references} anchorPrefix={anchorPrefix} />
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          ) : null}

          {!page && content.citedReferences.length > 0 ? (
            <div>
              <h3 className={subheading}>{t("vehicle.references.title")}</h3>
              <ol aria-label={t("howItWorks.referencesLabel")} className="mt-2 flex flex-col gap-2 text-xs text-muted">
                {content.citedReferences.map((reference) => (
                  <li key={reference.id} id={`${anchorPrefix}${reference.anchor}`} tabIndex={-1}>
                    <span className="font-mono">[{reference.number}]</span> {reference.citation}
                  </li>
                ))}
              </ol>
            </div>
          ) : null}
        </div>
      ) : (
        <p className="mt-6 text-muted">{t("howItWorks.empty")}</p>
      )}
    </section>
  );
}
