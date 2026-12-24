/**
 * Versioned SQL migrations in the Flyway style (D2).
 *
 * Files are named `V<number>__<description>.sql` and live in `apps/api/migrations`. Each
 * file runs in its own transaction together with its row in `schema_migrations`, so a
 * failed migration leaves nothing behind. Applied files are immutable: their SHA-256 is
 * verified on every run, before anything is executed.
 *
 * Run with `npm run db:migrate` (needs DATABASE_URL in the environment; never in a file).
 */
import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import pg from "pg";
import type { Queryable } from "../shared/db.js";

export const MIGRATIONS_DIR = fileURLToPath(new URL("../../migrations", import.meta.url));

/** Arbitrary constant: identifies this runner among the advisory locks of the database. */
const LOCK_KEY = 860_441_001;

const FILE_NAME = /^V(\d{1,9})__([A-Za-z0-9]+(?:_[A-Za-z0-9]+)*)\.sql$/;

/** Transaction control inside a file would break the one-transaction-per-file guarantee. */
const TRANSACTION_CONTROL = /^\s*(?:BEGIN|COMMIT|ROLLBACK|START\s+TRANSACTION)(?:\s+(?:WORK|TRANSACTION))?\s*;/im;

export interface Migration {
  version: number;
  description: string;
  script: string;
  sql: string;
  /** SHA-256 (hex) of the file with line endings normalized to LF. */
  checksum: string;
}

export interface MigrationResult {
  /** Scripts applied by this run, in order. */
  applied: string[];
  /** Number of migrations that were already applied. */
  alreadyApplied: number;
}

export class MigrationError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "MigrationError";
  }
}

export function checksumOf(sql: string): string {
  return createHash("sha256").update(sql.replace(/\r\n/g, "\n"), "utf8").digest("hex");
}

export function parseMigration(script: string, sql: string): Migration {
  const match = FILE_NAME.exec(script);
  const version = Number(match?.[1]);
  if (!match || version < 1) {
    throw new MigrationError(`Invalid migration file name "${script}" (expected V001__description.sql)`);
  }
  if (TRANSACTION_CONTROL.test(sql)) {
    throw new MigrationError(`${script} must not control transactions: the runner wraps each file in one`);
  }
  return { version, description: (match[2] ?? "").replaceAll("_", " "), script, sql, checksum: checksumOf(sql) };
}

/** Reads every `.sql` file of the directory, sorted by numeric version. */
export async function loadMigrations(directory: string = MIGRATIONS_DIR): Promise<Migration[]> {
  const scripts = (await readdir(directory)).filter((name) => name.toLowerCase().endsWith(".sql"));
  const migrations = await Promise.all(
    scripts.map(async (script) => parseMigration(script, await readFile(join(directory, script), "utf8"))),
  );
  migrations.sort((a, b) => a.version - b.version);
  migrations.forEach((migration, i) => {
    const previous = migrations[i - 1];
    if (previous?.version === migration.version) {
      throw new MigrationError(`Duplicate migration version: ${previous.script} and ${migration.script}`);
    }
  });
  return migrations;
}

interface AppliedRow {
  version: number;
  script: string;
  checksum: string;
}

/** Compares the history with the files and returns what is pending; throws on any divergence. */
function pendingMigrations(migrations: readonly Migration[], applied: readonly AppliedRow[]): Migration[] {
  const byVersion = new Map(migrations.map((m) => [m.version, m]));
  let latest = 0;
  for (const row of applied) {
    const local = byVersion.get(row.version);
    if (!local) throw new MigrationError(`Applied migration ${row.script} is missing from the migrations directory`);
    if (local.checksum !== row.checksum) {
      throw new MigrationError(
        `Checksum mismatch: ${local.script} changed after being applied. Restore it and add a new migration instead`,
      );
    }
    latest = Math.max(latest, row.version);
  }
  const done = new Set(applied.map((row) => row.version));
  const pending = migrations.filter((m) => !done.has(m.version));
  const late = pending.find((m) => m.version < latest);
  if (late) throw new MigrationError(`${late.script} is older than the latest applied version (${latest})`);
  return pending;
}

/** Message of any thrown value (connection errors may only carry a `code`). */
export function messageOf(error: unknown): string {
  const { message, code } = (error ?? {}) as { message?: string; code?: string };
  return message || code || "unknown error";
}

/**
 * Applies the pending migrations. `client` must be ONE session (pg.Client or a checked-out
 * pool client, never a Pool), because it holds transactions and a session advisory lock
 * that serializes concurrent runs.
 */
export async function migrate(client: Queryable, migrations: readonly Migration[]): Promise<MigrationResult> {
  await client.query("SELECT pg_advisory_lock($1)", [LOCK_KEY]);
  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version      integer PRIMARY KEY,
        description  text NOT NULL,
        script       text NOT NULL,
        checksum     text NOT NULL,
        applied_at   timestamptz NOT NULL DEFAULT now(),
        execution_ms integer NOT NULL
      )`);
    const { rows } = await client.query("SELECT version, script, checksum FROM schema_migrations ORDER BY version");
    const pending = pendingMigrations(migrations, rows as AppliedRow[]);

    const applied: string[] = [];
    for (const migration of pending) {
      const startedAt = performance.now();
      try {
        await client.query("BEGIN");
        await client.query(migration.sql);
        await client.query(
          `INSERT INTO schema_migrations (version, description, script, checksum, execution_ms)
           VALUES ($1, $2, $3, $4, $5)`,
          [
            migration.version,
            migration.description,
            migration.script,
            migration.checksum,
            Math.round(performance.now() - startedAt),
          ],
        );
        await client.query("COMMIT");
      } catch (error) {
        // The original error matters more than a rollback failure (e.g. a lost connection).
        await client.query("ROLLBACK").catch(() => undefined);
        throw new MigrationError(`${migration.script} failed and was rolled back: ${messageOf(error)}`, { cause: error });
      }
      applied.push(migration.script);
    }
    return { applied, alreadyApplied: rows.length };
  } finally {
    // If the connection was lost, the server already released the lock.
    await client.query("SELECT pg_advisory_unlock($1)", [LOCK_KEY]).catch(() => undefined);
  }
}

/** CLI: exit code 0 when the database is up to date, 1 on any failure. Never prints the URL. */
export async function main(env: NodeJS.ProcessEnv = process.env): Promise<number> {
  const connectionString = env["DATABASE_URL"]?.trim();
  if (!connectionString) {
    process.stderr.write("DATABASE_URL is required\n");
    return 1;
  }
  let client: pg.Client | undefined;
  try {
    const migrations = await loadMigrations();
    client = new pg.Client({ connectionString });
    await client.connect();
    const result = await migrate(client, migrations);
    for (const script of result.applied) process.stdout.write(`applied ${script}\n`);
    process.stdout.write(`${result.applied.length} applied, ${result.alreadyApplied} already up to date\n`);
    return 0;
  } catch (error) {
    process.stderr.write(`Migration failed: ${messageOf(error)}\n`);
    return 1;
  } finally {
    await client?.end().catch(() => undefined);
  }
}

// Runs only when executed directly (tsx apps/api/src/db/migrate.ts), never on import.
const entry = process.argv[1];
if (entry && import.meta.url === pathToFileURL(entry).href) {
  process.exitCode = await main();
}
