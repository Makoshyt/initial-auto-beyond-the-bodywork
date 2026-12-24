/** Package importer without a database: validation gate, transaction flow and report. */
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { IvfManifest } from "../../../../packages/ivf/src/index.js";
import type { Queryable } from "../shared/db.js";
import { DEFAULT_PACKAGES_DIR, main, printReport, seed } from "./seed.js";

interface Call {
  text: string;
  values: unknown[] | undefined;
}

/** Records every query; fails when a parameter contains `failOn`. */
function fakeClient(failOn?: string): Queryable & { calls: Call[]; control: () => string[] } {
  const calls: Call[] = [];
  return {
    calls,
    control: () => calls.map((c) => c.text).filter((t) => ["BEGIN", "COMMIT", "ROLLBACK"].includes(t)),
    async query(text: string, values?: unknown[]) {
      calls.push({ text, values });
      if (failOn !== undefined && values?.some((v) => String(v).includes(failOn))) throw new Error("boom");
      return { rows: text.includes("RETURNING id") ? [{ id: "1" }] : [] };
    },
  };
}

async function example(): Promise<IvfManifest> {
  return JSON.parse(await readFile(join(DEFAULT_PACKAGES_DIR, "ae86-demo/vehicle.ivf.json"), "utf8")) as IvfManifest;
}

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "seed-"));
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

async function writePackage(name: string, change: (manifest: IvfManifest) => void = () => undefined): Promise<void> {
  const manifest = await example();
  change(manifest);
  await writeFile(join(dir, `${name}.ivf.json`), JSON.stringify(manifest));
}

function printed(report: Awaited<ReturnType<typeof seed>>): { ok: boolean; lines: string[] } {
  const lines: string[] = [];
  const ok = printReport(report, { out: (l) => lines.push(l), err: (l) => lines.push(l) }, dir);
  return { ok, lines };
}

describe("seed", () => {
  it("imports the example packages by default, in one transaction each", async () => {
    const client = fakeClient();
    const report = await seed(client, [DEFAULT_PACKAGES_DIR]);
    expect(report.problems).toEqual([]);
    expect(report.packages).toMatchObject([{ id: "ae86-demo", errors: [] }]);
    expect(client.control()).toEqual(["BEGIN", "COMMIT"]);
  });

  it("sends package data only as parameters", async () => {
    const hostile = "x'); DROP TABLE vehicle; --";
    await writePackage("hostile", (m) => {
      m.vehicle.manufacturer = hostile;
      m.vehicle.version = hostile;
      m.components[0]!.name.en = hostile;
      m.specs[0]!.value = hostile;
    });
    const client = fakeClient();
    expect((await seed(client, [dir])).packages[0]?.errors).toEqual([]);

    const plain = fakeClient();
    await seed(plain, [DEFAULT_PACKAGES_DIR]);
    // The SQL text does not depend on the package.
    expect(client.calls.map((c) => c.text)).toEqual(plain.calls.map((c) => c.text));
    expect(client.calls.some((c) => c.values?.includes(hostile))).toBe(true);
  });

  it("never opens a transaction for an invalid package and still imports the others", async () => {
    await writePackage("a-invalid", (m) => {
      m.id = "invalid-demo";
      m.components[0]!.system = "missing";
    });
    await writePackage("b-valid");
    const client = fakeClient();
    const report = await seed(client, [dir]);
    expect(client.control()).toEqual(["BEGIN", "COMMIT"]);

    const { ok, lines } = printed(report);
    expect(ok).toBe(false);
    expect(lines).toEqual([
      "✖ a-invalid.ivf.json — not imported, 1 error(s)",
      '  /components/0/system [semantic] system "missing" is not declared in systems',
      "✔ b-valid.ivf.json — imported ae86-demo",
      "1 imported, 1 failed",
    ]);
  });

  it("rolls back only the package that fails in the database", async () => {
    await writePackage("a", (m) => (m.id = "demo-a"));
    await writePackage("b", (m) => (m.id = "demo-b"));
    const client = fakeClient("demo-a");
    const report = await seed(client, [dir]);
    expect(client.control()).toEqual(["BEGIN", "ROLLBACK", "BEGIN", "COMMIT"]);
    expect(report.packages).toMatchObject([
      { id: "demo-a", errors: [{ kind: "database", message: "rolled back: boom" }] },
      { id: "demo-b", errors: [] },
    ]);
  });

  it("refuses a second package with the same id", async () => {
    await writePackage("a");
    await writePackage("b");
    const client = fakeClient();
    const report = await seed(client, [dir]);
    expect(client.control()).toEqual(["BEGIN", "COMMIT"]);
    expect(report.packages[1]?.errors).toMatchObject([{ path: "/id", kind: "catalog" }]);
  });

  it("reports names that cannot form a slug", async () => {
    await writePackage("a", (m) => (m.vehicle.model = "トレノ"));
    const client = fakeClient();
    const report = await seed(client, [dir]);
    expect(client.calls).toEqual([]);
    expect(report.packages[0]?.errors).toMatchObject([{ path: "/vehicle/model", kind: "catalog" }]);
  });

  it("fails when a target does not exist or has no package", async () => {
    const { ok, lines } = printed(await seed(fakeClient(), [dir, join(dir, "nope")]));
    expect(ok).toBe(false);
    expect(lines).toEqual([
      "✖ . — no *.ivf.json manifest found",
      "✖ nope — path not found",
      "0 imported, 0 failed",
    ]);
  });
});

describe("main", () => {
  it("requires DATABASE_URL and rejects unknown options", async () => {
    const err: string[] = [];
    const io = { out: () => undefined, err: (l: string) => err.push(l) };
    expect(await main([], {}, io)).toBe(1);
    expect(err).toEqual(["DATABASE_URL is required"]);
    expect(await main(["--force"], {}, io)).toBe(2);
  });
});
