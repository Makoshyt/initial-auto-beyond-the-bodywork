/**
 * Validated configuration of the API, read only from environment variables.
 *
 * | Variable      | Required | Default                 | Rule                                      |
 * |---------------|----------|-------------------------|-------------------------------------------|
 * | DATABASE_URL  | yes      | —                       | `postgres://` or `postgresql://` URL      |
 * | CORS_ORIGINS  | no       | `http://localhost:5173` | comma-separated http(s) origins, no `*`   |
 * | PORT          | no       | `3000`                  | integer 1–65535                           |
 * | HOST          | no       | `127.0.0.1`             | non-empty host name or address            |
 * | LOG_LEVEL     | no       | `info`                  | fatal, error, warn, info, debug, trace, silent |
 * | RATE_LIMIT_MAX | no      | `100`                   | requests per minute per IP, integer 1–1000000 |
 * | API_DOCS_ENABLED | no    | `true`                  | `true` or `false`: serves Swagger UI at /api/docs |
 *
 * Error messages name the variable and the rule but never echo the value, so a
 * misconfigured DATABASE_URL (which contains credentials) never reaches the logs.
 */
export const LOG_LEVELS = ["fatal", "error", "warn", "info", "debug", "trace", "silent"] as const;
export type LogLevel = (typeof LOG_LEVELS)[number];

export const DEFAULT_CORS_ORIGINS = ["http://localhost:5173"] as const;

export const DEFAULT_RATE_LIMIT_MAX = 100;
const RATE_LIMIT_CEILING = 1_000_000;

export interface AppConfig {
  /** Connection string; optional only for apps built with injected repositories (tests). */
  databaseUrl?: string | undefined;
  /** Exact origins allowed by CORS; empty means cross-origin requests get no CORS headers. */
  corsOrigins: string[];
  port: number;
  host: string;
  logLevel: LogLevel;
  /** Requests per minute per client IP; `DEFAULT_RATE_LIMIT_MAX` when absent. */
  rateLimitMax?: number | undefined;
  /** Serves the OpenAPI page and document at /api/docs; true when absent. */
  docsEnabled?: boolean | undefined;
}

export class ConfigError extends Error {
  constructor(readonly problems: string[]) {
    super(`Invalid API configuration:\n- ${problems.join("\n- ")}`);
    this.name = "ConfigError";
  }
}

type Env = Readonly<Record<string, string | undefined>>;

function present(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

/** Normalizes one origin (`scheme://host[:port]`) or returns null when it is not one. */
export function parseOrigin(raw: string): string | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  if (url.username || url.password || url.search || url.hash) return null;
  if (url.pathname !== "/") return null;
  return url.origin;
}

export function loadConfig(env: Env = process.env): AppConfig {
  const problems: string[] = [];

  const databaseUrl = present(env["DATABASE_URL"]);
  if (!databaseUrl) problems.push("DATABASE_URL is required");
  else if (!/^postgres(?:ql)?:\/\//i.test(databaseUrl)) {
    problems.push("DATABASE_URL must start with postgres:// or postgresql://");
  }

  let corsOrigins: string[] = [...DEFAULT_CORS_ORIGINS];
  const rawCors = env["CORS_ORIGINS"];
  if (rawCors !== undefined) {
    corsOrigins = [];
    for (const entry of rawCors.split(",").map((s) => s.trim()).filter(Boolean)) {
      if (entry === "*") {
        problems.push("CORS_ORIGINS must list explicit origins; '*' is not allowed");
        continue;
      }
      const origin = parseOrigin(entry);
      if (origin === null) problems.push(`CORS_ORIGINS has an entry that is not an http(s) origin: "${entry}"`);
      else if (!corsOrigins.includes(origin)) corsOrigins.push(origin);
    }
  }

  let port = 3000;
  const rawPort = present(env["PORT"]);
  if (rawPort !== undefined) {
    port = /^\d{1,5}$/.test(rawPort) ? Number(rawPort) : Number.NaN;
    if (!Number.isInteger(port) || port < 1 || port > 65535) problems.push("PORT must be an integer between 1 and 65535");
  }

  const host = present(env["HOST"]) ?? "127.0.0.1";

  let logLevel: LogLevel = "info";
  const rawLevel = present(env["LOG_LEVEL"]);
  if (rawLevel !== undefined) {
    const level = rawLevel.toLowerCase();
    if ((LOG_LEVELS as readonly string[]).includes(level)) logLevel = level as LogLevel;
    else problems.push(`LOG_LEVEL must be one of: ${LOG_LEVELS.join(", ")}`);
  }

  let rateLimitMax = DEFAULT_RATE_LIMIT_MAX;
  const rawLimit = present(env["RATE_LIMIT_MAX"]);
  if (rawLimit !== undefined) {
    rateLimitMax = /^\d{1,7}$/.test(rawLimit) ? Number(rawLimit) : Number.NaN;
    if (!Number.isInteger(rateLimitMax) || rateLimitMax < 1 || rateLimitMax > RATE_LIMIT_CEILING) {
      problems.push(`RATE_LIMIT_MAX must be an integer between 1 and ${RATE_LIMIT_CEILING}`);
    }
  }

  const rawDocs = present(env["API_DOCS_ENABLED"])?.toLowerCase() ?? "true";
  if (rawDocs !== "true" && rawDocs !== "false") problems.push("API_DOCS_ENABLED must be true or false");
  const docsEnabled = rawDocs === "true";

  if (problems.length > 0) throw new ConfigError(problems);
  return { databaseUrl, corsOrigins, port, host, logLevel, rateLimitMax, docsEnabled };
}
