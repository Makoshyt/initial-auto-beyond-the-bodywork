/**
 * IVF validation CLI: `npm run ivf:validate -- <dir|file> [...]`.
 *
 * Validates every `*.ivf.json` manifest found (recursively) in the given
 * directories, prints readable errors with their JSON Pointer path and exits
 * with 1 when anything fails (2 for usage errors).
 *
 * Security: the CLI only READS files. It never imports, evaluates or executes
 * anything coming from a package; symbolic links are never followed and GLB
 * assets are checked (size + sha256) without being parsed.
 */
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { lstat, readdir, readFile, realpath } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { IVF_LIMITS } from "./limits.js";
import type { IvfManifest } from "./types.js";
import { isConfinedAssetPath, validateManifestText, type IvfErrorKind } from "./validate.js";

export interface CliIo {
  out: (line: string) => void;
  err: (line: string) => void;
}

export type CliErrorKind = IvfErrorKind | "asset" | "io";

export interface CliError {
  /** JSON Pointer inside the manifest ("" is the root). */
  path: string;
  message: string;
  kind: CliErrorKind;
}

export interface ManifestReport {
  file: string;
  errors: CliError[];
  manifest?: IvfManifest;
}

export const MANIFEST_SUFFIX = ".ivf.json";
/** Directory recursion depth limit (bounded traversal). */
export const MAX_DEPTH = 16;
/** Maximum number of manifests per run (bounded work for hostile trees). */
export const MAX_MANIFESTS = 1000;
const SKIPPED_DIRS = new Set(["node_modules"]);

export const USAGE = [
  "Usage: npm run ivf:validate -- <dir|file.ivf.json> [more paths...]",
  "",
  "Validates every *.ivf.json manifest (recursively) against IVF 0.1:",
  "JSON Schema, semantic checks and GLB asset size/sha256.",
  "Symbolic links are never followed. Exit codes: 0 valid, 1 invalid, 2 usage.",
].join("\n");

// C0/C1 controls (ESC included), LRM/RLM and bidirectional embeddings/overrides/isolates.
const UNSAFE_CHARS = new RegExp(
  "[\\u0000-\\u001F\\u007F-\\u009F\\u200E\\u200F\\u202A-\\u202E\\u2066-\\u2069]",
  "g",
);

/**
 * Makes text coming from a package safe for a terminal: control characters
 * (including ESC) and bidirectional overrides are shown as `\uXXXX`.
 */
export function sanitize(text: string): string {
  return text.replace(UNSAFE_CHARS, (ch) =>
    `\\u${ch.charCodeAt(0).toString(16).padStart(4, "0")}`,
  );
}

/** Path as shown in reports: relative to `cwd` when inside it, always terminal-safe. */
export function display(file: string, cwd: string): string {
  const rel = path.relative(cwd, file);
  const shown = rel === "" ? "." : rel.startsWith("..") || path.isAbsolute(rel) ? file : rel;
  return sanitize(shown.split(path.sep).join("/"));
}

async function sha256File(file: string): Promise<string> {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(file)) hash.update(chunk as Buffer);
  return hash.digest("hex");
}

/**
 * Checks the GLB assets of a manifest that already passed validation:
 * the file must exist inside `packageDir` without traversing symbolic links,
 * be a regular file within the size limit and match the declared bytes and sha256.
 */
export async function checkAssets(manifest: IvfManifest, packageDir: string): Promise<CliError[]> {
  const errors: CliError[] = [];
  const root = await realpath(packageDir);
  for (const [i, asset] of manifest.assets.entries()) {
    if (asset.path.startsWith("procedural:")) continue;
    const pathPtr = `/assets/${i}/path`;
    if (!isConfinedAssetPath(asset.path)) {
      errors.push({ path: pathPtr, kind: "asset", message: "asset path must stay inside the package directory" });
      continue;
    }
    let current = root;
    let reachable = true;
    for (const segment of asset.path.split("/")) {
      current = path.join(current, segment);
      try {
        const st = await lstat(current);
        if (st.isSymbolicLink()) {
          errors.push({ path: pathPtr, kind: "asset", message: "asset path must not go through symbolic links" });
          reachable = false;
          break;
        }
      } catch {
        errors.push({ path: pathPtr, kind: "asset", message: `asset file not found: ${asset.path}` });
        reachable = false;
        break;
      }
    }
    if (!reachable) continue;
    const st = await lstat(current);
    if (!st.isFile()) {
      errors.push({ path: pathPtr, kind: "asset", message: "asset path is not a regular file" });
      continue;
    }
    if (st.size > IVF_LIMITS.glbBytes) {
      errors.push({
        path: pathPtr,
        kind: "asset",
        message: `asset has ${st.size} bytes; the limit is ${IVF_LIMITS.glbBytes} bytes`,
      });
      continue;
    }
    if (asset.bytes !== undefined && st.size !== asset.bytes) {
      errors.push({
        path: `/assets/${i}/bytes`,
        kind: "asset",
        message: `declared ${asset.bytes} bytes but the file has ${st.size} bytes`,
      });
    }
    if (asset.sha256 !== undefined) {
      const actual = await sha256File(current);
      if (actual !== asset.sha256) {
        errors.push({ path: `/assets/${i}/sha256`, kind: "asset", message: `sha256 mismatch: file has ${actual}` });
      }
    }
  }
  return errors;
}

/** Validates one manifest file (size checked before reading; assets checked after). */
export async function validateManifestFile(file: string): Promise<ManifestReport> {
  try {
    const st = await lstat(file);
    if (st.isSymbolicLink()) {
      return { file, errors: [{ path: "", kind: "io", message: "refusing to follow a symbolic link" }] };
    }
    if (!st.isFile()) return { file, errors: [{ path: "", kind: "io", message: "not a regular file" }] };
    if (st.size > IVF_LIMITS.manifestBytes) {
      return {
        file,
        errors: [
          { path: "", kind: "size", message: `manifest has ${st.size} bytes; the limit is ${IVF_LIMITS.manifestBytes} bytes` },
        ],
      };
    }
    const text = await readFile(file, "utf8");
    const result = validateManifestText(text);
    if (!result.valid || !result.manifest) return { file, errors: result.errors };
    const assetErrors = await checkAssets(result.manifest, path.dirname(file));
    return assetErrors.length > 0 ? { file, errors: assetErrors } : { file, errors: [], manifest: result.manifest };
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code ?? "unknown error";
    return { file, errors: [{ path: "", kind: "io", message: `cannot read file (${code})` }] };
  }
}

export interface Collected {
  /** Absolute paths of the manifests found, in a stable order. */
  files: string[];
  /** Why the target (or part of it) could not be searched. */
  problems: string[];
}

async function walk(dir: string, depth: number, acc: Collected): Promise<void> {
  if (acc.files.length >= MAX_MANIFESTS) return;
  const entries = await readdir(dir, { withFileTypes: true });
  entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  for (const entry of entries) {
    // Symbolic links (to files or directories) are never followed.
    if (entry.isSymbolicLink()) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name.startsWith(".") || SKIPPED_DIRS.has(entry.name)) continue;
      if (depth >= MAX_DEPTH) {
        acc.problems.push(`directory depth limit (${MAX_DEPTH}) reached at ${full}`);
        continue;
      }
      await walk(full, depth + 1, acc);
    } else if (entry.isFile() && entry.name.endsWith(MANIFEST_SUFFIX)) {
      if (acc.files.length >= MAX_MANIFESTS) {
        acc.problems.push(`manifest limit (${MAX_MANIFESTS}) reached; remaining files were not validated`);
        return;
      }
      acc.files.push(full);
    }
  }
}

/**
 * Finds the manifests of one target: the file itself, or every `*.ivf.json` under a
 * directory. Never throws and never follows symbolic links. Shared with the API seed.
 */
export async function collectManifests(target: string): Promise<Collected> {
  let st;
  try {
    st = await lstat(target);
  } catch {
    return { files: [], problems: ["path not found"] };
  }
  if (st.isSymbolicLink()) return { files: [], problems: ["refusing to follow a symbolic link"] };
  if (st.isFile()) return { files: [target], problems: [] };
  if (!st.isDirectory()) return { files: [], problems: ["not a file or directory"] };

  const acc: Collected = { files: [], problems: [] };
  try {
    await walk(target, 0, acc);
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code ?? "unknown error";
    acc.problems.push(`cannot read directory (${code})`);
  }
  if (acc.files.length === 0 && acc.problems.length === 0) {
    acc.problems.push(`no *${MANIFEST_SUFFIX} manifest found`);
  }
  return acc;
}

/** Runs the CLI and resolves with the exit code (0 valid, 1 invalid, 2 usage). */
export async function runCli(argv: readonly string[], io: CliIo, cwd: string = process.cwd()): Promise<number> {
  const targets: string[] = [];
  for (const arg of argv) {
    if (arg === "--") continue;
    if (arg === "-h" || arg === "--help") {
      io.out(USAGE);
      return 0;
    }
    if (arg.startsWith("-")) {
      io.err(`Unknown option: ${sanitize(arg)}`);
      io.err(USAGE);
      return 2;
    }
    targets.push(arg);
  }
  if (targets.length === 0) {
    io.err(USAGE);
    return 2;
  }

  let failedTargets = 0;
  let valid = 0;
  let invalid = 0;
  const seen = new Set<string>();

  for (const target of targets) {
    const abs = path.resolve(cwd, target);
    const shown = display(abs, cwd);
    const { files, problems } = await collectManifests(abs);
    for (const problem of problems) io.out(`✖ ${shown} — ${sanitize(problem)}`);
    if (problems.length > 0) failedTargets++;

    for (const file of files) {
      if (seen.has(file)) continue;
      seen.add(file);
      const report = await validateManifestFile(file);
      const name = display(file, cwd);
      if (report.errors.length === 0 && report.manifest) {
        valid++;
        io.out(
          `✔ ${name} — valid IVF ${report.manifest.ivfVersion} (${report.manifest.components.length} components)`,
        );
      } else {
        invalid++;
        io.out(`✖ ${name} — ${report.errors.length} error(s)`);
        for (const error of report.errors) {
          io.out(`  ${sanitize(error.path === "" ? "(root)" : error.path)} [${error.kind}] ${sanitize(error.message)}`);
        }
      }
    }
  }

  io.out(`${valid} valid, ${invalid} invalid`);
  return invalid > 0 || failedTargets > 0 ? 1 : 0;
}

function invokedDirectly(): boolean {
  const entry = process.argv[1];
  if (entry === undefined) return false;
  try {
    return import.meta.url === pathToFileURL(path.resolve(entry)).href;
  } catch {
    return false;
  }
}

if (invokedDirectly()) {
  // `npm run` changes the cwd to the repository root; INIT_CWD keeps the caller's directory.
  const cwd = process.env["INIT_CWD"] ?? process.cwd();
  runCli(process.argv.slice(2), {
    out: (line) => process.stdout.write(`${line}\n`),
    err: (line) => process.stderr.write(`${line}\n`),
  }, cwd).then(
    (code) => {
      process.exitCode = code;
    },
    (error: unknown) => {
      process.stderr.write(`ivf:validate failed: ${sanitize(error instanceof Error ? error.message : String(error))}\n`);
      process.exitCode = 1;
    },
  );
}
