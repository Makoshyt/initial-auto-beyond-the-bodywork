/**
 * IVF import against a real PostgreSQL. Runs only when TEST_DATABASE_URL or DATABASE_URL is
 * set, in a throwaway schema dropped at the end; `public` is not touched.
 */
import { randomBytes } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import pg from "pg";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { validateManifest, type IvfManifest } from "../../../../packages/ivf/src/index.js";
import { API_PREFIX, buildApp } from "../app.js";
import { createMemoryRepositories, createPgRepositories } from "../catalog/repositories.js";
import { loadMigrations, migrate } from "./migrate.js";
import { DEFAULT_PACKAGES_DIR, seed } from "./seed.js";

const url = process.env["TEST_DATABASE_URL"] || process.env["DATABASE_URL"];

const TABLES = [
  "manufacturer",
  "vehicle",
  "generation",
  "engine",
  "vehicle_version",
  "license",
  "reference",
  "asset",
  "spec",
  "mechanical_system",
  "component",
  "component_reference",
  "component_relation",
  "failure_symptom",
] as const;

describe.skipIf(!url)("db:seed on PostgreSQL", () => {
  // Generated here (hex only), so it is safe as an identifier.
  const schema = `test_seed_${randomBytes(6).toString("hex")}`;
  let db: pg.Client;
  let dir: string;

  beforeAll(async () => {
    db = new pg.Client({ connectionString: url });
    await db.connect();
    await db.query(`CREATE SCHEMA ${schema}`);
    await db.query(`SET search_path TO ${schema}`);
    await migrate(db, await loadMigrations());
  });

  afterAll(async () => {
    try {
      await db.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
    } finally {
      await db.end();
    }
  });

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "seed-pg-"));
    await db.query(`TRUNCATE ${TABLES.join(", ")}`);
  });
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  async function example(): Promise<IvfManifest> {
    return JSON.parse(await readFile(join(DEFAULT_PACKAGES_DIR, "ae86-demo/vehicle.ivf.json"), "utf8")) as IvfManifest;
  }

  async function writePackage(name: string, manifest: IvfManifest): Promise<void> {
    await writeFile(join(dir, `${name}.ivf.json`), JSON.stringify(manifest));
  }

  async function counts(): Promise<Record<string, number>> {
    const result: Record<string, number> = {};
    for (const table of TABLES) {
      const { rows } = await db.query(`SELECT count(*)::int AS n FROM ${table}`);
      result[table] = (rows[0] as { n: number }).n;
    }
    return result;
  }

  /** Everything the API can read about one vehicle must equal the validated manifest. */
  async function expectSameCatalog(manifest: IvfManifest): Promise<void> {
    const actual = createPgRepositories(db);
    const expected = createMemoryRepositories([manifest]);
    const { id } = manifest;
    expect(await actual.vehicles.findBySlug(id)).toEqual(await expected.vehicles.findBySlug(id));
    expect(await actual.vehicles.findManifest(id)).toEqual(await expected.vehicles.findManifest(id));
    expect(await actual.references.listByVehicle(id)).toEqual(await expected.references.listByVehicle(id));
    const page = { limit: 500 };
    expect(await actual.components.listByVehicle(id, page)).toEqual(await expected.components.listByVehicle(id, page));
    for (const component of manifest.components) {
      expect(await actual.components.findById(id, component.id), component.id).toEqual(
        await expected.components.findById(id, component.id),
      );
    }
  }

  it("imports ae86-demo and the API serves it", async () => {
    const report = await seed(db, [DEFAULT_PACKAGES_DIR]);
    expect(report.packages).toMatchObject([{ id: "ae86-demo", errors: [] }]);
    await expectSameCatalog(await example());

    const app = buildApp(
      { corsOrigins: [], port: 0, host: "127.0.0.1", logLevel: "silent" },
      { repositories: createPgRepositories(db) },
    );
    try {
      const res = await app.inject({ method: "GET", url: `${API_PREFIX}/vehicles/ae86-demo` });
      expect(res.statusCode).toBe(200);
      expect(res.json()).toMatchObject({ slug: "ae86-demo", demonstration: true, model: "Sprinter Trueno" });

      const ivf = await app.inject({ method: "GET", url: `${API_PREFIX}/vehicles/ae86-demo/ivf` });
      expect(ivf.statusCode).toBe(200);
      expect(validateManifest(ivf.json()).errors).toEqual([]);
      const component = await app.inject({ method: "GET", url: `${API_PREFIX}/components/hood` });
      expect(component.json()).toMatchObject({ id: "hood", vehicle: "ae86-demo" });
    } finally {
      await app.close();
    }

    const { rows } = await db.query(
      `SELECT e.slug, e.code, e.manufacturer_id FROM vehicle_version v JOIN engine e ON e.id = v.engine_id`,
    );
    expect(rows).toEqual([{ slug: "toyota-4a-ge", code: "4A-GE", manufacturer_id: null }]);
    const assets = await db.query("SELECT slug, path, demonstration FROM asset");
    expect(assets.rows).toEqual([{ slug: "ae86-demo-geometry", path: "procedural:ae86-demo", demonstration: true }]);
  });

  it("is idempotent and keeps the vehicle_version id", async () => {
    await seed(db, [DEFAULT_PACKAGES_DIR]);
    const before = await counts();
    const version = await db.query("SELECT id FROM vehicle_version");
    expect((await seed(db, [DEFAULT_PACKAGES_DIR])).packages[0]?.errors).toEqual([]);
    expect(await counts()).toEqual(before);
    expect((await db.query("SELECT id FROM vehicle_version")).rows).toEqual(version.rows);
    await expectSameCatalog(await example());
  });

  it("updates a changed package, removing what left the manifest", async () => {
    const manifest = await example();
    await writePackage("a", manifest);
    await seed(db, [dir]);

    const wheels = manifest.components.filter((c) => c.system === "wheels").map((c) => c.id);
    manifest.components = manifest.components.filter((c) => !wheels.includes(c.id)).reverse();
    manifest.systems = manifest.systems.filter((s) => s.id !== "wheels").reverse();
    manifest.vehicle.version = "Changed";
    manifest.specs[0]!.value = 0.1;
    delete manifest.history;
    // Swapped node names would break a row-by-row upsert (they are unique in the package).
    const [first, second] = manifest.components as [IvfManifest["components"][0], IvfManifest["components"][0]];
    [first.nodeName, second.nodeName] = [second.nodeName, first.nodeName];
    await writePackage("a", manifest);

    expect((await seed(db, [dir])).packages[0]?.errors).toEqual([]);
    await expectSameCatalog(manifest);
  });

  it("rolls back completely a package refused by the database, keeping the others", async () => {
    // Accepted by the IVF schema (pattern only), refused by the `date` type.
    const bad = await example();
    bad.id = "bad-date";
    bad.vehicle.manufacturer = "Only In Bad Package";
    bad.references[0]!.accessed = "2026-02-31";
    await writePackage("a-bad", bad);
    await writePackage("b-good", await example());

    const report = await seed(db, [dir]);
    expect(report.packages).toMatchObject([
      { id: "bad-date", errors: [{ kind: "database" }] },
      { id: "ae86-demo", errors: [] },
    ]);
    const { rows } = await db.query("SELECT slug FROM manufacturer");
    expect(rows).toEqual([{ slug: "toyota" }]);
    await expectSameCatalog(await example());
  });

  it("keeps the previous version when a new one is invalid", async () => {
    const manifest = await example();
    await writePackage("a", manifest);
    await seed(db, [dir]);

    const broken = await example();
    broken.vehicle.version = "Broken";
    broken.references[0]!.accessed = "2026-02-31";
    await writePackage("a", broken);
    expect((await seed(db, [dir])).packages[0]?.errors).toHaveLength(1);
    await expectSameCatalog(manifest);
  });
});
