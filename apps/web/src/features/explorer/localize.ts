/**
 * Picks the text of an IVF localized field (`{ en, "pt-BR", … }`) for a language.
 * Order: exact language → primary subtag match (e.g. `pt` → `pt-BR`) → English → first
 * non-empty value → "".
 */
export type LocalizedTextLike = Readonly<Record<string, string | undefined>> | null | undefined;

export function localizeText(text: LocalizedTextLike, language: string | undefined): string {
  if (!text || typeof text !== "object") return "";
  const valid = (value: unknown): value is string => typeof value === "string" && value.length > 0;
  if (language) {
    const exact = text[language];
    if (valid(exact)) return exact;
    const primary = language.split("-")[0]?.toLowerCase();
    for (const [key, value] of Object.entries(text)) {
      if (valid(value) && key.split("-")[0]?.toLowerCase() === primary) return value;
    }
  }
  if (valid(text.en)) return text.en;
  for (const value of Object.values(text)) if (valid(value)) return value;
  return "";
}
