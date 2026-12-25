/**
 * Vehicle page `/garage/:vehicleId` (F8): verifiable technical sheet.
 *
 * - Short history, always flagged "not verified" (IVF 0.1 has no source field for it)
 *   and pointing to the numbered reference list.
 * - Specs in SpecRow: value, unit, source ([n] reference) and status badge; unverified
 *   badges carry an accessible tooltip explaining the status.
 * - "How it works": engine concepts and component functions, with status and sources.
 * - Numbered references, credits and licenses of the assets, and a CTA to the explorer.
 * - Loading, not-found, invalid-package and error states.
 *
 * Data comes only from the VehicleRepository (D11); this chunk never imports three.js.
 */
import { type ReactNode, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router-dom";
import {
  Button,
  buttonClasses,
  SectionHeading,
  SpecList,
  SpecRow,
  StatusBadge,
  StatusTooltip,
  safeExternalHref,
} from "../components/ui/index.js";
import { useVehicleRepository } from "../data/VehicleRepositoryContext";
import type { VehicleLookup } from "../data/vehicleRepository";
import { HowItWorksSection } from "../features/education/HowItWorksSection";
import { buildTechnicalSheet, type TechnicalSheet } from "../features/vehicle/technicalSheet";
import { isValidVehicleId } from "../vehicleId.js";
import { NotFoundPage } from "./NotFoundPage.js";

type PageState = { status: "loading" } | { status: "error" } | { status: "done"; lookup: VehicleLookup };

const LINK = "text-accent underline underline-offset-4 hover:text-paper";

export default function VehiclePage() {
  const { vehicleId } = useParams();
  if (!isValidVehicleId(vehicleId)) return <NotFoundPage />;
  return <VehicleSheetLoader key={vehicleId} vehicleId={vehicleId} />;
}

function VehicleSheetLoader({ vehicleId }: { vehicleId: string }) {
  const { t } = useTranslation();
  const repository = useVehicleRepository();
  const [state, setState] = useState<PageState>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    setState({ status: "loading" });
    repository.getVehicle(vehicleId).then(
      (lookup) => {
        if (active) setState({ status: "done", lookup });
      },
      () => {
        if (active) setState({ status: "error" });
      },
    );
    return () => {
      active = false;
    };
  }, [repository, vehicleId, attempt]);

  if (state.status === "loading") {
    return (
      <section aria-labelledby="vehicle-loading" className="mx-auto max-w-5xl">
        <title>{`${t("vehicle.eyebrow")} · ${t("app.titleSuffix")}`}</title>
        <h1 id="vehicle-loading" className="sr-only">
          {t("vehicle.eyebrow")}
        </h1>
        <p role="status" className="type-data text-muted">
          {t("vehicle.loading")}
        </p>
      </section>
    );
  }

  if (state.status === "error") {
    return (
      <ProblemPage titleKey="vehicle.error.title" description={t("vehicle.error.description")}>
        <Button variant="outline" className="mt-6" onClick={() => setAttempt((n) => n + 1)}>
          {t("vehicle.error.retry")}
        </Button>
      </ProblemPage>
    );
  }

  const { lookup } = state;
  if (lookup.status === "not-found") {
    return <ProblemPage titleKey="vehicle.notFound.title" description={t("vehicle.notFound.description", { vehicleId })} />;
  }
  if (lookup.status === "invalid") {
    return <ProblemPage titleKey="vehicle.invalid.title" description={t("vehicle.invalid.description", { vehicleId })} />;
  }
  return <VehicleSheet lookup={lookup} />;
}

function ProblemPage({
  titleKey,
  description,
  children,
}: {
  titleKey: string;
  description: string;
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <section aria-labelledby="vehicle-problem-title" className="mx-auto max-w-3xl">
      <title>{`${t(titleKey)} · ${t("app.titleSuffix")}`}</title>
      <p className="type-eyebrow text-accent">{t("vehicle.eyebrow")}</p>
      <h1 id="vehicle-problem-title" className="mt-3 text-4xl font-black uppercase">
        {t(titleKey)}
      </h1>
      <p className="mt-4 text-muted" role={children ? "alert" : undefined}>
        {description}
      </p>
      {children}
      <p className="mt-8">
        <Link to="/garage" className={LINK}>
          {t("vehicle.backToGarage")}
        </Link>
      </p>
    </section>
  );
}

function VehicleSheet({ lookup }: { lookup: Extract<VehicleLookup, { status: "ok" }> }) {
  const { t, i18n } = useTranslation();
  const language = i18n.resolvedLanguage ?? i18n.language;
  const sheet = useMemo(() => buildTechnicalSheet(lookup.manifest, language), [lookup.manifest, language]);
  const { vehicle } = sheet;
  const years = vehicle.years.end
    ? t("garage.yearsRange", { start: vehicle.years.start, end: vehicle.years.end })
    : t("garage.yearsOngoing", { start: vehicle.years.start });

  return (
    <article aria-labelledby="vehicle-title" className="mx-auto max-w-5xl" data-vehicle-id={sheet.id}>
      <title>{`${sheet.name} · ${t("app.titleSuffix")}`}</title>

      <header>
        <p className="type-eyebrow text-accent">{t("vehicle.eyebrow")}</p>
        <h1 id="vehicle-title" className="mt-3 text-4xl font-black uppercase">
          {sheet.name}
        </h1>
        {sheet.demonstration ? (
          <p role="note" className="mt-3 type-data uppercase text-accent" data-testid="vehicle-demo-notice">
            {t("vehicle.demonstration")}
          </p>
        ) : null}
        <dl className="mt-6 grid gap-x-8 gap-y-3 sm:grid-cols-2 lg:grid-cols-5">
          {(
            [
              ["manufacturer", vehicle.manufacturer],
              ["model", vehicle.model],
              ["generation", vehicle.generation],
              ["version", vehicle.version],
              ["years", years],
            ] as const
          ).map(([field, value]) => (
            <div key={field}>
              <dt className="type-eyebrow text-muted">{t(`vehicle.fields.${field}`)}</dt>
              <dd className="mt-1 text-paper">{value}</dd>
            </div>
          ))}
        </dl>
        <Link to={`/explore/${encodeURIComponent(sheet.id)}`} className={buttonClasses("primary", "mt-8")}>
          {t("vehicle.explore")}
        </Link>
        <p className="mt-3 type-data text-muted">{t("vehicle.exploreHint")}</p>
      </header>

      <HistorySection sheet={sheet} />
      <SpecsSection sheet={sheet} language={language} />
      <HowItWorksSection manifest={lookup.manifest} variant="page" />
      <ReferencesSection sheet={sheet} />
      <CreditsSection sheet={sheet} />
    </article>
  );
}

function HistorySection({ sheet }: { sheet: TechnicalSheet }) {
  const { t } = useTranslation();
  return (
    <section aria-labelledby="vehicle-history" className="mt-block">
      <SectionHeading id="vehicle-history" eyebrow={t("vehicle.history.eyebrow")} title={t("vehicle.history.title")} />
      {sheet.history ? (
        <>
          <p className="mt-6 max-w-(--container-measure) text-lead text-paper">{sheet.history}</p>
          <p className="mt-4 flex flex-wrap items-center gap-3 type-data text-muted">
            <StatusTooltip
              status="unverified"
              label={t("vehicle.status.unverified")}
              hint={t("vehicle.history.statusHint")}
            />
            {sheet.references.length > 0 ? (
              <a href="#vehicle-references" className={LINK}>
                {t("vehicle.history.seeReferences", { count: sheet.references.length })}
              </a>
            ) : (
              <span>{t("vehicle.history.noReferences")}</span>
            )}
          </p>
        </>
      ) : (
        <p className="mt-6 text-muted">{t("vehicle.history.empty")}</p>
      )}
    </section>
  );
}

function SpecsSection({ sheet, language }: { sheet: TechnicalSheet; language: string | undefined }) {
  const { t } = useTranslation();
  const labels = {
    source: t("vehicle.spec.source"),
    noSource: t("vehicle.spec.noSource"),
    notAvailable: t("vehicle.spec.notAvailable"),
    verified: t("vehicle.status.verified"),
    unverified: t("vehicle.status.unverified"),
  };
  return (
    <section aria-labelledby="vehicle-specs" className="mt-block">
      <SectionHeading
        id="vehicle-specs"
        eyebrow={t("vehicle.specs.eyebrow")}
        title={t("vehicle.specs.title")}
        description={t("vehicle.specs.description")}
      />
      {sheet.specs.length > 0 ? (
        <SpecList className="mt-6">
          {sheet.specs.map((spec) => (
            <SpecRow
              key={spec.key}
              label={spec.label}
              value={spec.value}
              unit={spec.unit}
              status={spec.status}
              locale={language ?? "en"}
              labels={labels}
              statusHint={spec.reference ? t("vehicle.spec.statusHint") : t("vehicle.spec.statusHintNoSource")}
              {...(spec.reference
                ? {
                    source: {
                      label: spec.reference.shortLabel,
                      ...(spec.reference.url ? { href: spec.reference.url } : {}),
                    },
                  }
                : {})}
            />
          ))}
        </SpecList>
      ) : (
        <p className="mt-6 text-muted">{t("vehicle.specs.empty")}</p>
      )}
    </section>
  );
}

function ReferencesSection({ sheet }: { sheet: TechnicalSheet }) {
  const { t } = useTranslation();
  return (
    <section aria-labelledby="vehicle-references" className="mt-block">
      <SectionHeading
        id="vehicle-references"
        eyebrow={t("vehicle.references.eyebrow")}
        title={t("vehicle.references.title")}
        description={t("vehicle.references.description")}
      />
      {sheet.references.length > 0 ? (
        <ol aria-label={t("vehicle.references.listLabel")} className="mt-6 border-t border-hairline">
          {sheet.references.map((reference) => {
            const href = safeExternalHref(reference.url);
            return (
              <li
                key={reference.id}
                id={reference.anchor}
                className="grid grid-cols-[3rem_1fr] gap-x-4 border-b border-hairline py-3"
              >
                <span aria-hidden="true" className="font-mono text-accent">
                  [{reference.number}]
                </span>
                <span className="text-paper">
                  <span className="sr-only">{t("vehicle.references.number", { number: reference.number })} </span>
                  <cite className="not-italic">{reference.citation}</cite>
                  {href ? (
                    <>
                      {" "}
                      <a href={href} rel="noopener noreferrer" className={LINK}>
                        {t("vehicle.references.link")}
                      </a>
                    </>
                  ) : null}
                  {reference.accessed ? (
                    <span className="block type-data text-muted">
                      {t("vehicle.references.accessed", { date: reference.accessed })}
                    </span>
                  ) : null}
                </span>
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="mt-6 text-muted">{t("vehicle.references.empty")}</p>
      )}
    </section>
  );
}

function CreditsSection({ sheet }: { sheet: TechnicalSheet }) {
  const { t } = useTranslation();
  return (
    <section aria-labelledby="vehicle-credits" className="mt-block">
      <SectionHeading
        id="vehicle-credits"
        eyebrow={t("vehicle.credits.eyebrow")}
        title={t("vehicle.credits.title")}
        description={t("vehicle.credits.description")}
      />
      <ul aria-label={t("vehicle.credits.listLabel")} className="mt-6 border-t border-hairline">
        {sheet.credits.map((credit) => {
          const licenseHref = safeExternalHref(credit.license?.url);
          return (
            <li key={credit.assetId} data-asset-id={credit.assetId} className="border-b border-hairline py-4">
              <p className="font-bold text-paper">{credit.description}</p>
              {credit.demonstration ? (
                <p className="mt-1 type-data uppercase text-accent">{t("vehicle.demonstration")}</p>
              ) : null}
              <dl className="mt-3 grid gap-x-8 gap-y-2 sm:grid-cols-[10rem_1fr]">
                <dt className="type-eyebrow text-muted">{t("vehicle.credits.license")}</dt>
                <dd className="text-paper">
                  {credit.license ? (
                    licenseHref ? (
                      <a href={licenseHref} rel="noopener noreferrer" className={LINK}>
                        {credit.license.spdx}
                      </a>
                    ) : (
                      credit.license.spdx
                    )
                  ) : (
                    <StatusBadge status="unverified" label={t("vehicle.credits.licenseMissing")} />
                  )}
                </dd>
                {credit.license ? (
                  <>
                    <dt className="type-eyebrow text-muted">{t("vehicle.credits.holder")}</dt>
                    <dd className="text-paper">{credit.license.holder}</dd>
                  </>
                ) : null}
                {credit.license?.attribution ? (
                  <>
                    <dt className="type-eyebrow text-muted">{t("vehicle.credits.attribution")}</dt>
                    <dd className="text-muted">{credit.license.attribution}</dd>
                  </>
                ) : null}
                <dt className="type-eyebrow text-muted">{t("vehicle.credits.path")}</dt>
                <dd>
                  <code className="font-mono text-caption text-muted">{credit.path}</code>
                </dd>
              </dl>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
