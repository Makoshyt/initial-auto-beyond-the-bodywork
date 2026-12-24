/**
 * Catalog seed: `npm run db:seed [-- <dir|file.ivf.json> ...]`.
 *
 * Finds the IVF packages (default: packages/ivf-examples), validates each one with
 * packages/ivf (schema, semantics and GLB hashes) and imports the valid ones, each in its
 * own transaction. A package that fails is reported and does not affect the others.
 *
 * Needs DATABASE_URL in the environment (never in a file) and a migrated database.
 */
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import pg from "pg";
import { collectManifests, display, sanitize, validateManifestFile, type CliIo } from "../../../../packages/ivf/src/cli.js";
import { importPackage, PackageImportError } from "../catalog/importPackage.js";
import type { Queryable } from "../shared/db.js";
import { messageOf } from "./migrate.js";

export const DEFAULT_PACKAGES_DIR = fileURLToPath(new URL("../../../../packages/ivf-examples", import.meta.url));

export interface PackageError {
  /** JSON Pointer inside the manifest ("" is the root). */
  path: string;
  /** Validator kinds, plus "catalog" (not representable) and "database". */
  kind: string;
  message: string;
}

export interface PackageReport {
  file: string;
  /** Manifest id; absent when the manifest is invalid. */
  id?: string;
  /** Empty when the package was imported. */
  errors: PackageError[];
}

export interface SeedReport {
  packages: PackageReport[];
  /** Targets that could not be (completely) searched. */
  problems: { target: string; message: string }[];
}

const UNDEFINED_TABLE = "42P01";

function importError(error: unknown): PackageError {
  if (error instanceof PackageImportError) return { path: error.path, kind: "catalog", message: error.message };
  const hint =
    (error as { code?: string } | null)?.code === UNDEFINED_TABLE ? " (run `npm run db:migrate` first)" : "";
  return { path: "", kind: "database", message: `rolled back: ${messageOf(error)}${hint}` };
}

/** Validates and imports every package under `targets` (absolute paths). Never throws for a bad package. */
export async function seed(client: Queryable, targets: readonly string[]): Promise<SeedReport> {
  const report: SeedReport = { packages: [], problems: [] };
  const files = new Set<string>();
  for (const target of targets) {
    const found = await collectManifests(target);
    for (const file of found.files) files.add(file);
    for (const message of found.problems) report.problems.push({ target, message });
  }

  const seenIds = new Set<string>();
  for (const file of files) {
    const { manifest, errors } = await validateManifestFile(file);
    if (!manifest) {
      report.packages.push({ file, errors });
      continue;
    }
    const { id } = manifest;
    if (seenIds.has(id)) {
      // Importing it would silently overwrite the first package.
      report.packages.push({
        file,
        id,
        errors: [{ path: "/id", kind: "catalog", message: `another package of this run already uses the id "${id}"` }],
      });
      continue;
    }
    seenIds.add(id);
    try {
      await importPackage(client, manifest);
      report.packages.push({ file, id, errors: [] });
    } catch (error) {
      report.packages.push({ file, id, errors: [importError(error)] });
    }
  }
  return report;
}

/** Prints the report and returns true when everything was imported. */
export function printReport(report: SeedReport, io: CliIo, cwd: string): boolean {
  for (const { target, message } of report.problems) io.out(`✖ ${display(target, cwd)} — ${sanitize(message)}`);
  let failed = 0;
  for (const { file, id, errors } of report.packages) {
    const name = display(file, cwd);
    if (errors.length === 0) {
      io.out(`✔ ${name} — imported ${id}`);
      continue;
    }
    failed++;
    io.out(`✖ ${name} — not imported, ${errors.length} error(s)`);
    for (const error of errors) {
      io.out(`  ${sanitize(error.path || "(root)")} [${error.kind}] ${sanitize(error.message)}`);
    }
  }
  io.out(`${report.packages.length - failed} imported, ${failed} failed`);
  return failed === 0 && report.problems.length === 0;
}

const STDIO: CliIo = {
  out: (line) => process.stdout.write(`${line}\n`),
  err: (line) => process.stderr.write(`${line}\n`),
};

/** CLI: exit code 0 when every package was imported, 1 on any failure, 2 for usage errors. */
export async function main(
  argv: readonly string[] = process.argv.slice(2),
  env: NodeJS.ProcessEnv = process.env,
  io: CliIo = STDIO,
): Promise<number> {
  const args = argv.filter((arg) => arg !== "--");
  const option = args.find((arg) => arg.startsWith("-"));
  if (option !== undefined) {
    io.err(`Unknown option: ${sanitize(option)}`);
    io.err("Usage: npm run db:seed [-- <dir|file.ivf.json> ...]");
    return 2;
  }
  const connectionString = env["DATABASE_URL"]?.trim();
  if (!connectionString) {
    io.err("DATABASE_URL is required");
    return 1;
  }
  // `npm run` changes the cwd to the repository root; INIT_CWD keeps the caller's directory.
  const cwd = env["INIT_CWD"] ?? process.cwd();
  const targets = args.length > 0 ? args.map((arg) => path.resolve(cwd, arg)) : [DEFAULT_PACKAGES_DIR];

  let client: pg.Client | undefined;
  try {
    client = new pg.Client({ connectionString });
    // A lost connection also rejects the running query, which is what gets reported.
    client.on("error", () => undefined);
    await client.connect();
    return printReport(await seed(client, targets), io, cwd) ? 0 : 1;
  } catch (error) {
    io.err(`Seed failed: ${sanitize(messageOf(error))}`);
    return 1;
  } finally {
    await client?.end().catch(() => undefined);
  }
}

// Runs only when executed directly (tsx apps/api/src/db/seed.ts), never on import.
const entry = process.argv[1];
if (entry && import.meta.url === pathToFileURL(entry).href) {
  process.exitCode = await main();
}
