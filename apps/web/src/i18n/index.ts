import i18next, { type i18n as I18n } from "i18next";
import { initReactI18next } from "react-i18next";
import en from "../locales/en.json";
import ptBR from "../locales/pt-BR.json";

/**
 * Internationalization (i18next + react-i18next).
 *
 * - Languages: English (default and fallback) and Brazilian Portuguese.
 * - Detection order: explicit choice saved in localStorage → navigator.languages
 *   → English. Only an explicit choice is persisted (no cookies, no tracking).
 * - The <html lang> attribute follows the active language.
 * Resources are bundled (two small JSON files), so initialization is
 * synchronous and the landing renders without waiting for any request.
 */

export const SUPPORTED_LANGUAGES = ["en", "pt-BR"] as const;
export type SupportedLanguage = (typeof SUPPORTED_LANGUAGES)[number];
export const DEFAULT_LANGUAGE: SupportedLanguage = "en";
export const LANGUAGE_STORAGE_KEY = "initial-auto.language";

/** Endonyms: each language is always shown in its own language. */
export const LANGUAGE_NAMES: Readonly<Record<SupportedLanguage, string>> = {
  en: "English",
  "pt-BR": "Português (Brasil)",
};

export const resources = {
  en: { translation: en },
  "pt-BR": { translation: ptBR },
} as const;

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function isSupportedLanguage(value: unknown): value is SupportedLanguage {
  return typeof value === "string" && (SUPPORTED_LANGUAGES as readonly string[]).includes(value);
}

/**
 * Maps a BCP 47 tag from the browser to a supported language.
 * Any Portuguese variant maps to pt-BR (closest available), any English variant to en.
 */
export function normalizeLanguage(tag: unknown): SupportedLanguage | undefined {
  if (typeof tag !== "string") return undefined;
  const value = tag.trim().toLowerCase().replace(/_/g, "-");
  if (value.length === 0 || value.length > 35) return undefined;
  const primary = value.split("-")[0];
  if (primary === "pt") return "pt-BR";
  if (primary === "en") return "en";
  return undefined;
}

export function getBrowserStorage(): StorageLike | undefined {
  try {
    return typeof window !== "undefined" ? window.localStorage : undefined;
  } catch {
    // Access to localStorage can throw (privacy settings, sandboxed iframes).
    return undefined;
  }
}

export function readStoredLanguage(storage: StorageLike | undefined = getBrowserStorage()): SupportedLanguage | undefined {
  try {
    const value = storage?.getItem(LANGUAGE_STORAGE_KEY);
    return isSupportedLanguage(value) ? value : undefined;
  } catch {
    return undefined;
  }
}

export function storeLanguage(language: SupportedLanguage, storage: StorageLike | undefined = getBrowserStorage()): void {
  try {
    storage?.setItem(LANGUAGE_STORAGE_KEY, language);
  } catch {
    // Quota or privacy errors: the choice simply is not remembered.
  }
}

export function getNavigatorLanguages(): readonly string[] {
  if (typeof navigator === "undefined") return [];
  if (Array.isArray(navigator.languages) && navigator.languages.length > 0) return navigator.languages;
  return navigator.language ? [navigator.language] : [];
}

export interface DetectionInput {
  stored?: SupportedLanguage | undefined;
  languages?: readonly string[] | undefined;
}

/** Saved choice first, then the first supported browser language, then English. */
export function detectLanguage({ stored, languages = [] }: DetectionInput = {}): SupportedLanguage {
  if (isSupportedLanguage(stored)) return stored;
  for (const tag of languages) {
    const language = normalizeLanguage(tag);
    if (language) return language;
  }
  return DEFAULT_LANGUAGE;
}

export function applyDocumentLanguage(language: string, doc: Document | undefined = typeof document !== "undefined" ? document : undefined): void {
  if (!doc) return;
  doc.documentElement.lang = isSupportedLanguage(language) ? language : (normalizeLanguage(language) ?? DEFAULT_LANGUAGE);
}

export interface CreateI18nOptions {
  /** Register the instance as the global react-i18next instance (the app singleton only). */
  react?: boolean;
  /** Keep <html lang> in sync with the active language (default true). */
  syncDocumentLanguage?: boolean;
}

export function createI18n(language: SupportedLanguage, options: CreateI18nOptions = {}): I18n {
  const { react = false, syncDocumentLanguage = true } = options;
  const instance = i18next.createInstance();
  if (syncDocumentLanguage) {
    instance.on("languageChanged", (lng: string) => applyDocumentLanguage(lng));
  }
  if (react) instance.use(initReactI18next);
  void instance.init({
    resources,
    lng: language,
    fallbackLng: DEFAULT_LANGUAGE,
    supportedLngs: [...SUPPORTED_LANGUAGES],
    load: "currentOnly",
    initAsync: false,
    // React already escapes rendered strings.
    interpolation: { escapeValue: false },
    react: { useSuspense: false },
  });
  if (syncDocumentLanguage) applyDocumentLanguage(language);
  return instance;
}

/** Current supported language of an instance (falls back to English). */
export function currentLanguage(instance: I18n): SupportedLanguage {
  const lng = instance.resolvedLanguage ?? instance.language;
  return isSupportedLanguage(lng) ? lng : (normalizeLanguage(lng) ?? DEFAULT_LANGUAGE);
}

/** Explicit user choice: validated, persisted in localStorage and applied. */
export async function setLanguage(
  instance: I18n,
  language: string,
  storage: StorageLike | undefined = getBrowserStorage(),
): Promise<void> {
  if (!isSupportedLanguage(language)) return;
  storeLanguage(language, storage);
  await instance.changeLanguage(language);
}

/** Application singleton, used by react-i18next hooks across the app. */
export const i18n = createI18n(
  detectLanguage({ stored: readStoredLanguage(), languages: getNavigatorLanguages() }),
  { react: true },
);

export default i18n;
