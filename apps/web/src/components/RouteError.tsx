import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

/**
 * Error boundary for the route tree (e.g. a lazy chunk that failed to load).
 * Details are not shown to the user to avoid leaking internals.
 */
export function RouteError() {
  const { t } = useTranslation();
  return (
    <main className="min-h-screen bg-ink px-6 py-10 text-paper">
      <title>{`${t("error.title")} · ${t("app.titleSuffix")}`}</title>
      <h1 className="text-3xl font-bold">{t("error.title")}</h1>
      <p className="mt-4 text-muted">{t("error.description")}</p>
      <Link to="/" className="mt-6 inline-block text-accent underline">
        {t("error.back")}
      </Link>
    </main>
  );
}
