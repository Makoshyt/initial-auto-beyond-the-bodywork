import { useTranslation } from "react-i18next";

/** About the project. */
export default function AboutPage() {
  const { t } = useTranslation();
  return (
    <section aria-labelledby="about-title" className="mx-auto max-w-3xl">
      <title>{`${t("about.title")} · ${t("app.titleSuffix")}`}</title>
      <h1 id="about-title" className="text-4xl font-black uppercase">
        {t("about.title")}
      </h1>
      <p className="mt-4 text-muted">{t("about.body")}</p>
    </section>
  );
}
