import { useId } from "react";
import { useTranslation } from "react-i18next";
import { currentLanguage, LANGUAGE_NAMES, setLanguage, SUPPORTED_LANGUAGES } from "../i18n/index.js";

/**
 * Language selector shown in the header. A native <select> keeps keyboard and
 * screen-reader support for free; the label is visually hidden but announced.
 * Each option carries its own lang attribute so it is pronounced correctly.
 */
export function LanguageSwitcher() {
  const { t, i18n } = useTranslation();
  const id = useId();
  const value = currentLanguage(i18n);

  return (
    <div className="flex items-center">
      <label htmlFor={id} className="sr-only">
        {t("language.label")}
      </label>
      <select
        id={id}
        value={value}
        onChange={(event) => {
          void setLanguage(i18n, event.target.value);
        }}
        className="min-h-11 rounded-sm border border-hairline bg-ink px-2 text-caption text-paper"
      >
        {SUPPORTED_LANGUAGES.map((language) => (
          <option key={language} value={language} lang={language}>
            {LANGUAGE_NAMES[language]}
          </option>
        ))}
      </select>
    </div>
  );
}
