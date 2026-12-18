/**
 * Minimal database port used by the PostgreSQL repositories.
 *
 * `pg.Pool` satisfies it; tests can pass a fake. Every query MUST use placeholders
 * (`$1`, `$2`, ...) with `values`: user input is never concatenated into SQL text.
 */
import pg from "pg";

export interface Queryable {
  query(text: string, values?: unknown[]): Promise<{ rows: unknown[] }>;
}

export interface Database extends Queryable {
  end(): Promise<void>;
}

/**
 * Creates the connection pool. The URL comes only from the environment (config.ts) and
 * is never logged. Connections are opened lazily, on the first query.
 */
export function createPool(databaseUrl: string): Database {
  const pool = new pg.Pool({ connectionString: databaseUrl, max: 10, idleTimeoutMillis: 30_000 });
  // An idle client error must not crash the process; it is reported without connection data.
  pool.on("error", (error: Error) => {
    process.stderr.write(`[api] idle PostgreSQL client error: ${error.message}\n`);
  });
  return pool;
}

/** `numeric` columns arrive as strings from pg; converts them without losing nulls. */
export function toNumberOrNull(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}
