import { useTranslation } from "react-i18next";

/** Virtual garage. The vehicle collection is connected in a later task. */
export default function GaragePage() {
  const { t } = useTranslation();
  return (
    <section aria-labelledby="garage-title" className="mx-auto max-w-4xl">
      <title>{`${t("garage.title")} · ${t("app.titleSuffix")}`}</title>
      <h1 id="garage-title" className="text-4xl font-black uppercase">
        {t("garage.title")}
      </h1>
      <p className="mt-4 text-muted">{t("garage.description")}</p>
    </section>
  );
}
