/** Migration runner without a database: file loading, history checks and transaction flow. */
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Queryable } from "../shared/db.js";
import { checksumOf, loadMigrations, main, migrate, parseMigration } from "./migrate.js";

const V1 = parseMigration("V001__init.sql", "CREATE TABLE a (id int);");
const V2 = parseMigration("V002__more_tables.sql", "CREATE TABLE b (id int);");
const V3 = parseMigration("V003__last.sql", "CREATE TABLE c (id int);");

function fakeClient(history: unknown[] = [], failOn?: string): Queryable & { log: string[] } {
  const log: string[] = [];
  return {
    log,
    async query(text: string) {
      log.push(text.trim());
      if (failOn !== undefined && text === failOn) throw new Error("boom");
      return { rows: text.startsWith("SELECT version") ? history : [] };
    },
  };
}

const row = (m: typeof V1) => ({ version: m.version, script: m.script, checksum: m.checksum });

describe("migration files", () => {
  let dir: string;
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "migrations-"));
  });
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("are sorted by numeric version and ignore other file types", async () => {
    await writeFile(join(dir, "V10__ten.sql"), "SELECT 10;");
    await writeFile(join(dir, "V2__two_words.sql"), "SELECT 2;");
    await writeFile(join(dir, "README.md"), "notes");
    const loaded = await loadMigrations(dir);
    expect(loaded.map((m) => [m.version, m.description])).toEqual([
      [2, "two words"],
      [10, "ten"],
    ]);
  });

  it("reject duplicate versions", async () => {
    await writeFile(join(dir, "V1__a.sql"), "SELECT 1;");
    await writeFile(join(dir, "V001__b.sql"), "SELECT 1;");
    await expect(loadMigrations(dir)).rejects.toThrow(/Duplicate migration version/);
  });

  it.each(["init.sql", "V001_init.sql", "V0__zero.sql", "V1.1__dotted.sql"])("reject the file name %s", (name) => {
    expect(() => parseMigration(name, "SELECT 1;")).toThrow(/Invalid migration file name/);
  });

  it("reject transaction control", () => {
    expect(() => parseMigration("V001__x.sql", "SELECT 1;\nCOMMIT;")).toThrow(/must not control transactions/);
  });

  it("have a checksum independent of line endings but sensitive to content", () => {
    expect(checksumOf("a\r\nb")).toBe(checksumOf("a\nb"));
    expect(checksumOf("a\nb")).not.toBe(checksumOf("a\nc"));
  });

  it("of the repository start with V001__init.sql", async () => {
    expect((await loadMigrations())[0]?.script).toBe("V001__init.sql");
  });
});

describe("migrate", () => {
  it("runs each pending file in its own transaction", async () => {
    const client = fakeClient([row(V1)]);
    expect(await migrate(client, [V1, V2, V3])).toEqual({ applied: [V2.script, V3.script], alreadyApplied: 1 });
    expect(client.log).not.toContain(V1.sql);
    const flow = client.log.filter((q) => ["BEGIN", "COMMIT", V2.sql, V3.sql].includes(q));
    expect(flow).toEqual(["BEGIN", V2.sql, "COMMIT", "BEGIN", V3.sql, "COMMIT"]);
  });

  it("rolls back, stops and releases the lock when a file fails", async () => {
    const client = fakeClient([], V2.sql);
    await expect(migrate(client, [V1, V2, V3])).rejects.toThrow("V002__more_tables.sql failed and was rolled back: boom");
    expect(client.log).toContain("ROLLBACK");
    expect(client.log).not.toContain(V3.sql);
    expect(client.log.at(-1)).toMatch(/pg_advisory_unlock/);
  });

  it.each([
    ["an applied file that changed", [{ ...row(V1), checksum: "0".repeat(64) }], [V1, V2], /Checksum mismatch/],
    ["an applied file that disappeared", [row(V1)], [V2], /is missing/],
    ["a file older than the latest applied", [row(V1), row(V3)], [V1, V2, V3], /older than the latest/],
  ])("refuses %s before executing anything", async (_label, history, files, message) => {
    const client = fakeClient(history);
    await expect(migrate(client, files)).rejects.toThrow(message);
    expect(client.log).not.toContain("BEGIN");
  });
});

describe("main", () => {
  it("fails without DATABASE_URL", async () => {
    expect(await main({})).toBe(1);
  });
});
