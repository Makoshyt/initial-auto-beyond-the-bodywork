/**
 * Keeps docs/pt-BR/05-banco-e-api.md true: the ER diagram and the index tables are compared
 * with the SQL migrations, the endpoints with docs/api/openapi.json, and every example is
 * requested from the API (in-memory catalog, no database).
 */
import { readdirSync, readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import type { IvfManifest } from "../../../packages/ivf/src/index.js";
import { buildApp } from "./app.js";
import { createMemoryRepositories } from "./catalog/repositories.js";
import { MIGRATIONS_DIR } from "./db/migrate.js";

const read = (path: string): string => readFileSync(new URL(`../../../${path}`, import.meta.url), "utf8");

const doc = read("docs/pt-BR/05-banco-e-api.md");
const manifestText = read("packages/ivf-examples/ae86-demo/vehicle.ivf.json");
const sql = readdirSync(MIGRATIONS_DIR)
  .filter((name) => name.endsWith(".sql"))
  .sort()
  .map((name) => read(`apps/api/migrations/${name}`))
  .join("\n");

const all = (text: string, pattern: RegExp): string[][] => [...text.matchAll(pattern)].map((m) => m.slice(1));

/** CREATE TABLE statements as [name, body]. */
const tables = all(sql, /^CREATE TABLE (\w+) \(\n([\s\S]*?)\n\);/gm) as [string, string][];

describe("ER diagram", () => {
  const diagram = /```mermaid\n(erDiagram\n[\s\S]*?)\n```/.exec(doc)?.[1] ?? "";

  it("has every table with its columns and types", () => {
    const expected = new Map(tables.map(([table, body]) => [table, all(body, /^ {2}([a-z_]\w*) +(\w+)/gm)]));
    for (const [table, body] of all(sql, /^ALTER TABLE (\w+)([^;]*);/gm) as [string, string][]) {
      expected.get(table)!.push(...all(body, /ADD COLUMN (\w+) +(\w+)/g));
    }
    const documented = new Map(
      (all(diagram, /^ {4}(\w+) \{\n([\s\S]*?)\n {4}\}/gm) as [string, string][]).map(([table, body]) => [
        table,
        all(body, /^ {8}(\w+) (\w+)/gm).map(([type, column]) => [column, type]),
      ]),
    );

    expect(expected.size).toBeGreaterThan(0);
    expect([...documented.keys()].sort()).toEqual([...expected.keys()].sort());
    for (const [table, columns] of expected) {
      expect(documented.get(table)!.map(String).sort(), table).toEqual(columns.map(String).sort());
    }
  });

  it("has every foreign key", () => {
    const expected = new Set(
      tables.flatMap(([table, body]) => all(body, /REFERENCES (\w+)/g).map(([parent]) => `${parent} > ${table}`)),
    );
    const documented = all(diagram, /^ {4}(\w+) \|[|o]--o\{ (\w+) :/gm).map(([parent, child]) => `${parent} > ${child}`);
    expect(expected.size).toBeGreaterThan(0);
    expect(documented.sort()).toEqual([...expected].sort());
  });
});

describe("indexes", () => {
  const rows = doc.split("\n").filter((line) => line.startsWith("| "));

  it("justifies every explicit index, and no other", () => {
    const expected = all(sql, /^CREATE INDEX (\w+) ON (\w+ \([^)]+\));/gm).map(([name, on]) => `${name} on ${on}`);
    const documented = rows.flatMap((row) =>
      all(row, /^\| `(\w+_idx)` \| `([^`]+)` \| \S.+ \|$/g).map(([name, on]) => `${name} on ${on}`),
    );
    expect(expected.length).toBeGreaterThan(0);
    expect(documented.sort()).toEqual(expected.sort());
  });

  it("justifies every index created by a UNIQUE constraint", () => {
    const expected = tables.flatMap(([table, body]) => [
      ...all(body, /^ {2}UNIQUE \(([^)]+)\)/gm).map(([columns]) => `${table} (${columns})`),
      ...all(body, /^ {2}([a-z_]+) .*\bUNIQUE\b/gm).map(([column]) => `${table} (${column})`),
    ]);
    const documented = rows.flatMap((row) => all(row, /^\| `(\w+ \([^)]+\))` \| \S.+ \|$/g).map(([on]) => on));
    expect(expected.length).toBeGreaterThan(0);
    expect(documented.sort()).toEqual(expected.sort());
  });
});

describe("API contracts", () => {
  it("lists every endpoint of the OpenAPI document, and no other", () => {
    const { paths } = JSON.parse(read("docs/api/openapi.json")) as { paths: Record<string, object> };
    const documented = all(doc, /^\| `GET (\/[^`]+)` \|/gm).map(([path]) => path);
    expect(documented.sort()).toEqual(Object.keys(paths).sort());
  });

  const EXAMPLE = /```http\nGET (\S+)\n```\n\nResposta `(\d{3}) [^`]+`[^`]*(?:`[^`\n]+`[^`]*)*\n\n```json( trecho)?\n([\s\S]*?)\n```/g;
  const examples = all(doc, EXAMPLE).map(([path, status, excerpt, body]) => ({
    path: path!,
    status: Number(status),
    excerpt: excerpt !== undefined,
    body: JSON.parse(body!) as unknown,
  }));

  const apps: ReturnType<typeof buildApp>[] = [];
  afterEach(async () => {
    while (apps.length > 0) await apps.pop()!.close();
  });

  /** API in the situation that produces `status`. */
  function appFor(status: number): ReturnType<typeof buildApp> {
    const manifest = JSON.parse(manifestText) as IvfManifest;
    const manifests = status === 409 ? [manifest, { ...manifest, id: "zz-test-copy" }] : [manifest];
    const app = buildApp(
      {
        corsOrigins: [],
        port: 0,
        host: "127.0.0.1",
        logLevel: "silent",
        ...(status === 429 ? { rateLimitMax: 1 } : {}),
      },
      {
        repositories: createMemoryRepositories(manifests),
        ping: async () => {
          if (status === 503) throw new Error("unavailable");
        },
      },
    );
    apps.push(app);
    return app;
  }

  /** `actual` with each list cut to the length shown in the excerpt; nothing else is relaxed. */
  function cutLike(actual: unknown, shown: unknown): unknown {
    if (Array.isArray(actual)) {
      if (!Array.isArray(shown) || shown.length === 0) return actual;
      return actual.slice(0, shown.length).map((item, i) => cutLike(item, shown[i]));
    }
    if (actual === null || typeof actual !== "object") return actual;
    const shownFields = (shown ?? {}) as Record<string, unknown>;
    return Object.fromEntries(Object.entries(actual).map(([key, value]) => [key, cutLike(value, shownFields[key])]));
  }

  it("has a checked response for every example request", () => {
    expect(examples).toHaveLength(all(doc, /^(```http)$/gm).length);
    expect(new Set(examples.map((e) => e.status))).toEqual(new Set([200, 400, 404, 409, 429, 503]));
  });

  it.each(examples)("GET $path answers $status as documented", async ({ path, status, excerpt, body }) => {
    const app = appFor(status);
    if (status === 429) await app.inject({ url: path });
    const res = await app.inject({ url: path });

    expect(res.statusCode).toBe(status);
    expect(res.headers["content-type"]).toMatch(status === 200 ? /^application\/json/ : /^application\/problem\+json/);
    const actual: unknown = res.json();
    expect(body).toEqual(excerpt ? cutLike(actual, body) : actual);
  });
});
