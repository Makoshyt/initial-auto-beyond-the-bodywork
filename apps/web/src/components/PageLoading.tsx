import { useTranslation } from "react-i18next";

/** Fallback shown while a lazy page chunk is downloading. */
export function PageLoading() {
  const { t } = useTranslation();
  return (
    <p role="status" className="font-mono text-sm text-muted">
      {t("app.loading")}
    </p>
  );
}
