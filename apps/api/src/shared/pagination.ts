/**
 * Cursor pagination shared by every listing of the API.
 *
 * Premise of the project: `limit` defaults to 20 and is capped at 50; the cursor is the
 * key (slug or id) of the last item of the previous page. Keys are ASCII slugs, so plain
 * code-unit comparison in JavaScript matches `COLLATE "C"` ordering in PostgreSQL.
 */
export const PAGE_LIMIT_DEFAULT = 20;
export const PAGE_LIMIT_MAX = 50;

export interface PageQuery {
  limit: number;
  /** Key of the last item already received; absent on the first page. */
  cursor?: string | undefined;
}

export interface Page<T> {
  items: T[];
  /** Cursor of the next page, or null when this is the last one. */
  nextCursor: string | null;
}

/** Byte-order comparison (same order as `COLLATE "C"`). */
export function compareKeys(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * Builds a page from rows fetched with `LIMIT limit + 1`: the extra row only tells
 * whether another page exists and is never returned.
 */
export function toPage<T>(rows: readonly T[], limit: number, keyOf: (item: T) => string): Page<T> {
  const items = rows.slice(0, limit);
  const last = items[items.length - 1];
  return { items, nextCursor: rows.length > limit && last !== undefined ? keyOf(last) : null };
}

/** Pages an in-memory list already sorted by `keyOf` (used by the in-memory repositories). */
export function pageOf<T>(sorted: readonly T[], query: PageQuery, keyOf: (item: T) => string): Page<T> {
  const { cursor } = query;
  const after = cursor === undefined ? sorted : sorted.filter((item) => compareKeys(keyOf(item), cursor) > 0);
  return toPage(after.slice(0, query.limit + 1), query.limit, keyOf);
}
