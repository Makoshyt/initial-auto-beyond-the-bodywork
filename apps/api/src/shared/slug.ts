/**
 * Derives a URL slug from a display name (used for manufacturers, which IVF identifies
 * by name only). Diacritics are removed; anything else becomes a single hyphen.
 */
export function slugify(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64)
    .replace(/-+$/g, "");
}
