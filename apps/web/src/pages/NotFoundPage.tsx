import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

/** 404 page: unknown routes and invalid vehicle ids. Kept in the main chunk (tiny). */
export function NotFoundPage() {
  const { t } = useTranslation();
  return (
    <section aria-labelledby="not-found-title" className="mx-auto max-w-3xl">
      <title>{`${t("notFound.title")} · ${t("app.titleSuffix")}`}</title>
      <p className="font-mono text-xs uppercase tracking-[0.3em] text-accent">404</p>
      <h1 id="not-found-title" className="mt-2 text-4xl font-black uppercase">
        {t("notFound.title")}
      </h1>
      <p className="mt-4 text-muted">{t("notFound.description")}</p>
      <Link to="/" className="mt-8 inline-block text-accent underline">
        {t("notFound.back")}
      </Link>
    </section>
  );
}
