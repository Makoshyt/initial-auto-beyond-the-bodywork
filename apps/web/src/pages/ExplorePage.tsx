import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router-dom";
import { isValidVehicleId } from "../vehicleId.js";
import { NotFoundPage } from "./NotFoundPage.js";

/**
 * 3D explorer route. The viewer (three.js) is added in a later task and will
 * be loaded on demand from this chunk only.
 */
export default function ExplorePage() {
  const { t } = useTranslation();
  const { vehicleId } = useParams();
  if (!isValidVehicleId(vehicleId)) return <NotFoundPage />;

  const title = t("explore.title", { vehicleId });
  return (
    <section aria-labelledby="explore-title" className="mx-auto max-w-4xl">
      <title>{`${title} · ${t("app.titleSuffix")}`}</title>
      <p className="font-mono text-xs uppercase tracking-[0.3em] text-accent">{t("explore.eyebrow")}</p>
      <h1 id="explore-title" className="mt-2 text-4xl font-black uppercase">
        {title}
      </h1>
      <p className="mt-4 text-muted">{t("explore.demoNotice")}</p>
      <Link
        to={`/garage/${encodeURIComponent(vehicleId)}`}
        className="mt-8 inline-block text-accent underline"
      >
        {t("explore.back")}
      </Link>
    </section>
  );
}
