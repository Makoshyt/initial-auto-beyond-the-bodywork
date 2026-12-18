import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { Button, StatusBadge } from "../components/ui/index.js";
import { useVehicleRepository } from "../data/VehicleRepositoryContext";
import type { VehicleSummary } from "../data/vehicleRepository";
import { type GarageEntry, toGarageEntries } from "../features/garage/garageIndex";

type GarageState =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; vehicles: VehicleSummary[] };

/**
 * Virtual garage (F7): an editorial, numbered index of the vehicles whose IVF package
 * passed validation. It lists only what the repository returns — no future vehicles,
 * no invented values — and handles the loading, empty and error states.
 */
export default function GaragePage() {
  const { t, i18n } = useTranslation();
  const repository = useVehicleRepository();
  const [state, setState] = useState<GarageState>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    setState({ status: "loading" });
    repository.listVehicles().then(
      (vehicles) => {
        if (active) setState({ status: "ready", vehicles });
      },
      () => {
        if (active) setState({ status: "error" });
      },
    );
    return () => {
      active = false;
    };
  }, [repository, attempt]);

  const entries = useMemo(
    () => (state.status === "ready" ? toGarageEntries(state.vehicles, i18n.language) : []),
    [state, i18n.language],
  );

  return (
    <section aria-labelledby="garage-title" className="mx-auto max-w-5xl">
      <title>{`${t("garage.title")} · ${t("app.titleSuffix")}`}</title>
      <p className="type-eyebrow text-accent">{t("garage.eyebrow")}</p>
      <h1 id="garage-title" className="mt-3 text-4xl font-black uppercase">
        {t("garage.title")}
      </h1>
      <p className="mt-4 max-w-(--container-measure) text-muted">{t("garage.description")}</p>

      <div className="mt-block">
        {state.status === "loading" ? (
          <p role="status" className="type-data text-muted">
            {t("garage.loading")}
          </p>
        ) : null}

        {state.status === "error" ? (
          <div role="alert" className="border-t border-hairline pt-6">
            <h2 className="text-title font-bold text-paper">{t("garage.error.title")}</h2>
            <p className="mt-2 text-muted">{t("garage.error.description")}</p>
            <Button variant="outline" className="mt-6" onClick={() => setAttempt((n) => n + 1)}>
              {t("garage.error.retry")}
            </Button>
          </div>
        ) : null}

        {state.status === "ready" && entries.length === 0 ? (
          <div className="border-t border-hairline pt-6">
            <h2 className="text-title font-bold text-paper">{t("garage.empty.title")}</h2>
            <p className="mt-2 text-muted">{t("garage.empty.description")}</p>
          </div>
        ) : null}

        {state.status === "ready" && entries.length > 0 ? (
          <>
            <p className="type-data text-muted">{t("garage.count", { count: entries.length })}</p>
            <ol aria-label={t("garage.listLabel")} className="mt-4 border-b border-hairline">
              {entries.map((entry) => (
                <GarageIndexItem key={entry.id} entry={entry} />
              ))}
            </ol>
          </>
        ) : null}
      </div>
    </section>
  );
}

function GarageIndexItem({ entry }: { entry: GarageEntry }) {
  const { t } = useTranslation();
  const years = entry.years.end
    ? t("garage.yearsRange", { start: entry.years.start, end: entry.years.end })
    : t("garage.yearsOngoing", { start: entry.years.start });

  return (
    <li data-vehicle-id={entry.id} className="grid gap-4 border-t border-hairline py-6 md:grid-cols-[5rem_1fr]">
      <span aria-hidden="true" className="font-mono text-3xl font-bold text-accent">
        {entry.number}
      </span>
      <div>
        <h2 className="text-title font-bold text-paper">
          <Link to={entry.href} className="underline decoration-1 underline-offset-4 hover:text-accent">
            {entry.name}
          </Link>
        </h2>
        {entry.demonstration ? (
          <p className="mt-2 type-data uppercase text-accent">{t("garage.demonstration")}</p>
        ) : null}
        <dl className="mt-4 grid gap-x-8 gap-y-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <dt className="type-eyebrow text-muted">{t("garage.fields.manufacturer")}</dt>
            <dd className="mt-1 text-paper">{entry.manufacturer}</dd>
          </div>
          <div>
            <dt className="type-eyebrow text-muted">{t("garage.fields.generation")}</dt>
            <dd className="mt-1 text-paper">{entry.generation}</dd>
          </div>
          <div>
            <dt className="type-eyebrow text-muted">{t("garage.fields.engine")}</dt>
            <dd className="mt-1 flex flex-wrap items-center gap-2 text-paper">
              {entry.engine ? (
                <>
                  <span>{entry.engine.text}</span>
                  <StatusBadge status={entry.engine.status} label={t(`garage.status.${entry.engine.status}`)} />
                </>
              ) : (
                <span className="text-muted">{t("garage.notDeclared")}</span>
              )}
            </dd>
          </div>
          <div>
            <dt className="type-eyebrow text-muted">{t("garage.fields.years")}</dt>
            <dd className="mt-1 text-paper">{years}</dd>
          </div>
        </dl>
      </div>
    </li>
  );
}
