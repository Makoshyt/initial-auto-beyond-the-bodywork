/**
 * Migrations against a real PostgreSQL. Runs only when TEST_DATABASE_URL or DATABASE_URL is
 * set. Everything happens in throwaway schemas, dropped at the end; `public` is not touched.
 * The rows are fictional.
 */
import { randomBytes } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createPgRepositories } from "../catalog/repositories.js";
import { loadMigrations, migrate, parseMigration } from "./migrate.js";

const url = process.env["TEST_DATABASE_URL"] || process.env["DATABASE_URL"];

const TABLES = [
  "asset",
  "component",
  "component_reference",
  "component_relation",
  "engine",
  "failure_symptom",
  "generation",
  "license",
  "manufacturer",
  "mechanical_system",
  "reference",
  "schema_migrations",
  "spec",
  "vehicle",
  "vehicle_version",
];

const PACKAGE_TABLES = [
  "asset",
  "component",
  "component_reference",
  "component_relation",
  "failure_symptom",
  "license",
  "mechanical_system",
  "reference",
  "spec",
];

/** Two identical fictional packages (demo-a and demo-b) of the same generation. */
const FIXTURE = `
  INSERT INTO manufacturer (slug, name) VALUES ('maker', 'Maker');
  INSERT INTO vehicle (manufacturer_id, slug, name) SELECT id, 'model', 'Model' FROM manufacturer;
  INSERT INTO generation (vehicle_id, slug, name) SELECT id, 'g1', 'G1' FROM vehicle;
  INSERT INTO engine (manufacturer_id, slug, code) SELECT id, 'e1', 'E1' FROM manufacturer;
  INSERT INTO vehicle_version (generation_id, engine_id, slug, name, title, year_start, year_end)
    SELECT g.id, e.id, s.slug, 'Base', '{"en": "Demo"}'::jsonb, 1990, 1995
    FROM generation g, engine e, (VALUES ('demo-a'), ('demo-b')) AS s (slug);
  INSERT INTO license (vehicle_version_id, slug, spdx, holder) SELECT id, 'mit', 'MIT', 'Contributors' FROM vehicle_version;
  INSERT INTO asset (vehicle_version_id, license_id, slug, path, demonstration)
    SELECT vehicle_version_id, id, 'model', 'procedural:demo', true FROM license;
  INSERT INTO reference (vehicle_version_id, slug, kind, title, accessed)
    SELECT id, 'book', 'book', 'Fictional book', DATE '2026-01-02' FROM vehicle_version;
  INSERT INTO spec (vehicle_version_id, reference_id, position, key, value_number, unit)
    SELECT vehicle_version_id, id, 0, 'engine.bore', 80.5, 'mm' FROM reference;
  INSERT INTO spec (vehicle_version_id, position, key, value_text, unit)
    SELECT id, 1, 'engine.code', 'E1', '' FROM vehicle_version;
  INSERT INTO mechanical_system (vehicle_version_id, position, slug, kind, name)
    SELECT id, 0, 'engine', 'engine', '{"en": "Engine"}'::jsonb FROM vehicle_version;
  INSERT INTO component (vehicle_version_id, mechanical_system_id, slug, name, function, description, node_name)
    SELECT sy.vehicle_version_id, sy.id, s.slug, '{"en": "Part"}'::jsonb, '{"en": "Function"}'::jsonb,
           '{"en": "Description"}'::jsonb, 'Node_' || s.slug
    FROM mechanical_system sy, (VALUES ('crankshaft'), ('rod')) AS s (slug);
  INSERT INTO component_reference (vehicle_version_id, component_id, reference_id, position)
    SELECT c.vehicle_version_id, c.id, r.id, 0
    FROM component c JOIN reference r ON r.vehicle_version_id = c.vehicle_version_id;
  INSERT INTO component_relation (vehicle_version_id, component_id, target_component_id, reference_id, position, type)
    SELECT c.vehicle_version_id, c.id, t.id, r.id, 0, 'drives'
    FROM component c
    JOIN component t ON t.vehicle_version_id = c.vehicle_version_id AND t.slug = 'rod'
    JOIN reference r ON r.vehicle_version_id = c.vehicle_version_id
    WHERE c.slug = 'crankshaft';
  INSERT INTO failure_symptom (vehicle_version_id, component_id, reference_id, position, description)
    SELECT c.vehicle_version_id, c.id, r.id, 0, '{"en": "Noise"}'::jsonb
    FROM component c JOIN reference r ON r.vehicle_version_id = c.vehicle_version_id;
`;

describe.skipIf(!url)("migrations on PostgreSQL", () => {
  const schemas: string[] = [];
  const clients: pg.Client[] = [];

  async function connect(schema: string): Promise<pg.Client> {
    const client = new pg.Client({ connectionString: url });
    await client.connect();
    clients.push(client);
    await client.query(`SET search_path TO ${schema}`);
    return client;
  }

  /** The name is generated here (hex only), so it is safe as an identifier. */
  async function freshSchema(): Promise<{ schema: string; client: pg.Client }> {
    const schema = `test_migrate_${randomBytes(6).toString("hex")}`;
    const client = await connect(schema);
    await client.query(`CREATE SCHEMA ${schema}`);
    schemas.push(schema);
    return { schema, client };
  }

  async function tablesOf(client: pg.Client): Promise<string[]> {
    const { rows } = await client.query(
      `SELECT table_name::text AS name FROM information_schema.tables
       WHERE table_schema = current_schema() ORDER BY table_name::text COLLATE "C"`,
    );
    return rows.map((r: { name: string }) => r.name);
  }

  afterAll(async () => {
    const [first] = clients;
    try {
      for (const schema of schemas) await first?.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
    } finally {
      await Promise.all(clients.map((c) => c.end()));
    }
  });

  describe("runner", () => {
    it("migrates from scratch and is idempotent", async () => {
      const { client } = await freshSchema();
      const migrations = await loadMigrations();

      expect((await migrate(client, migrations)).applied).toEqual(migrations.map((m) => m.script));
      expect(await tablesOf(client)).toEqual(TABLES);
      expect(await migrate(client, migrations)).toEqual({ applied: [], alreadyApplied: migrations.length });

      const { rows } = await client.query("SELECT version, checksum FROM schema_migrations ORDER BY version");
      expect(rows).toEqual(migrations.map((m) => ({ version: m.version, checksum: m.checksum })));
    });

    it("rolls back the whole failing file and keeps the previous ones", async () => {
      const { client } = await freshSchema();
      const good = parseMigration("V001__good.sql", "CREATE TABLE good (id int);");
      const bad = parseMigration("V002__bad.sql", "CREATE TABLE half (id int); SELECT * FROM missing_table;");

      await expect(migrate(client, [good, bad])).rejects.toThrow(/V002__bad\.sql failed and was rolled back/);
      expect(await tablesOf(client)).toEqual(["good", "schema_migrations"]);

      const fixed = parseMigration("V002__bad.sql", "CREATE TABLE half (id int);");
      expect(await migrate(client, [good, fixed])).toEqual({ applied: ["V002__bad.sql"], alreadyApplied: 1 });
    });

    it("refuses an applied file that was edited", async () => {
      const { client } = await freshSchema();
      await migrate(client, [parseMigration("V001__a.sql", "CREATE TABLE a (id int);")]);
      const edited = parseMigration("V001__a.sql", "CREATE TABLE a (id bigint);");
      await expect(migrate(client, [edited])).rejects.toThrow(/Checksum mismatch/);
    });

    it("applies each file once when two processes start together", async () => {
      const { schema, client } = await freshSchema();
      const other = await connect(schema);
      const migrations = await loadMigrations();
      const results = await Promise.all([migrate(client, migrations), migrate(other, migrations)]);
      expect(results.flatMap((r) => r.applied)).toEqual(migrations.map((m) => m.script));
    });
  });

  describe("schema", () => {
    let db: pg.Client;

    beforeAll(async () => {
      db = (await freshSchema()).client;
      await migrate(db, await loadMigrations());
      await db.query(FIXTURE);
    });

    /** SQLSTATE of a statement that must fail, or "accepted" when it does not. */
    async function sqlState(sql: string): Promise<string> {
      await db.query("BEGIN");
      try {
        await db.query(sql);
        return "accepted";
      } catch (error) {
        return (error as { code?: string }).code ?? "unknown";
      } finally {
        await db.query("ROLLBACK");
      }
    }

    it("indexes every foreign key and stores no binaries", async () => {
      const unindexed = await db.query(
        `SELECT c.conname FROM pg_constraint c
         JOIN pg_namespace n ON n.oid = c.connamespace
         WHERE c.contype = 'f' AND n.nspname = current_schema()
           AND NOT EXISTS (
             SELECT 1 FROM pg_index i WHERE i.indrelid = c.conrelid AND i.indkey[0] = c.conkey[1]
           )`,
      );
      expect(unindexed.rows).toEqual([]);

      const binary = await db.query(
        "SELECT table_name FROM information_schema.columns WHERE table_schema = current_schema() AND data_type = 'bytea'",
      );
      expect(binary.rows).toEqual([]);
    });

    it.each([
      ["duplicate manufacturer slug", "INSERT INTO manufacturer (slug, name) VALUES ('maker', 'Other')", "23505"],
      ["duplicate version slug", "UPDATE vehicle_version SET slug = 'demo-a'", "23505"],
      ["duplicate component slug in a package", "UPDATE component SET slug = 'rod'", "23505"],
      ["malformed slug", "INSERT INTO manufacturer (slug, name) VALUES ('Not A Slug', 'Other')", "23514"],
      ["localized text without English", `UPDATE component SET name = '{"pt-BR": "Peça"}'`, "23514"],
      ["localized text that is not an object", `UPDATE component SET name = '["en"]'`, "23514"],
      ["unknown status", "UPDATE spec SET status = 'probably'", "23514"],
      ["verified spec without source", "UPDATE spec SET status = 'verified', reference_id = NULL", "23514"],
      ["verified relation without source", "UPDATE component_relation SET status = 'verified', reference_id = NULL", "23514"],
      ["verified symptom without source", "UPDATE failure_symptom SET status = 'verified', reference_id = NULL", "23514"],
      ["spec with two values", "UPDATE spec SET value_text = 'x', value_number = 1", "23514"],
      ["spec without value", "UPDATE spec SET value_text = NULL, value_number = NULL", "23514"],
      ["end year before start year", "UPDATE vehicle_version SET year_end = 1980", "23514"],
      ["component related to itself", "UPDATE component_relation SET target_component_id = component_id", "23514"],
      ["asset path outside the package", "UPDATE asset SET path = '../x.glb'", "23514"],
      ["asset file without hash", "UPDATE asset SET path = 'models/x.glb'", "23514"],
      ["non-https reference URL", "UPDATE reference SET url = 'javascript:alert(1)'", "23514"],
    ])("rejects %s", async (_label, sql, code) => {
      expect(await sqlState(sql)).toBe(code);
    });

    it("rejects links between different packages", async () => {
      const otherRow = (table: string) =>
        `(SELECT x.id FROM ${table} x JOIN vehicle_version v ON v.id = x.vehicle_version_id WHERE v.slug = 'demo-b' LIMIT 1)`;
      const ofDemoA = "WHERE vehicle_version_id = (SELECT id FROM vehicle_version WHERE slug = 'demo-a')";
      for (const [table, column, target] of [
        ["spec", "reference_id", "reference"],
        ["asset", "license_id", "license"],
        ["component", "mechanical_system_id", "mechanical_system"],
        ["component_reference", "reference_id", "reference"],
        ["component_relation", "target_component_id", "component"],
        ["failure_symptom", "reference_id", "reference"],
      ] as const) {
        expect(await sqlState(`UPDATE ${table} SET ${column} = ${otherRow(target)} ${ofDemoA}`), table).toBe("23503");
      }
    });

    it.each(["manufacturer", "vehicle", "generation", "engine", "license", "reference", "mechanical_system"])(
      "does not delete a %s that is in use",
      async (table) => {
        expect(await sqlState(`DELETE FROM ${table}`)).toBe("23503");
      },
    );

    it("deletes a package with all its content and nothing else", async () => {
      await db.query("BEGIN");
      try {
        await db.query("DELETE FROM vehicle_version WHERE slug = 'demo-a'");
        for (const table of PACKAGE_TABLES) {
          const { rows } = await db.query(
            `SELECT DISTINCT v.slug FROM ${table} x LEFT JOIN vehicle_version v ON v.id = x.vehicle_version_id`,
          );
          expect(rows, table).toEqual([{ slug: "demo-b" }]);
        }
        expect((await db.query("SELECT slug FROM manufacturer")).rows).toHaveLength(1);
      } finally {
        await db.query("ROLLBACK");
      }
    });

    it("serves the queries of every PostgreSQL repository", async () => {
      const repos = createPgRepositories(db);

      expect(await repos.manufacturers.findBySlug("maker")).toEqual({ slug: "maker", name: "Maker", vehicleCount: 2 });
      expect((await repos.manufacturers.list({ limit: 20 })).items).toHaveLength(1);

      const first = await repos.vehicles.list({ limit: 1, manufacturer: "maker" });
      expect(first).toMatchObject({ items: [{ slug: "demo-a" }], nextCursor: "demo-a" });
      const second = await repos.vehicles.list({ limit: 1, cursor: "demo-a" });
      expect(second).toMatchObject({ items: [{ slug: "demo-b" }], nextCursor: null });

      expect(await repos.vehicles.findBySlug("demo-a")).toEqual({
        slug: "demo-a",
        name: { en: "Demo" },
        manufacturer: { slug: "maker", name: "Maker" },
        model: "Model",
        generation: "G1",
        version: "Base",
        yearStart: 1990,
        yearEnd: 1995,
        demonstration: true,
        history: null,
        specs: [
          { key: "engine.bore", label: null, value: 80.5, unit: "mm", sourceRef: "book", status: "unverified" },
          { key: "engine.code", label: null, value: "E1", unit: "", sourceRef: null, status: "unverified" },
        ],
        systems: [{ id: "engine", kind: "engine", name: { en: "Engine" }, description: null, componentCount: 2 }],
      });
      expect((await repos.vehicles.findSpecs(["demo-a", "demo-b"], ["engine.code"])).size).toBe(2);
      expect(await repos.vehicles.findBySlug("missing")).toBeNull();
      // Rows without ivf_version (imported before V002) have no complete manifest to serve.
      expect(await repos.vehicles.findManifest("demo-a")).toBeNull();
      expect(await repos.components.findVehicleSlugs("rod", 5)).toEqual(["demo-a", "demo-b"]);
      expect(await repos.components.findVehicleSlugs("rod", 1)).toEqual(["demo-a"]);

      const components = await repos.components.listByVehicle("demo-a", { limit: 20, system: "engine" });
      expect(components?.items.map((c) => c.id)).toEqual(["crankshaft", "rod"]);
      expect(await repos.components.findById("demo-a", "crankshaft")).toMatchObject({
        id: "crankshaft",
        system: "engine",
        nodeName: "Node_crankshaft",
        sourceRefs: ["book"],
        relations: [{ type: "drives", target: "rod", description: null, sourceRef: "book", status: "unverified" }],
        failureSymptoms: [{ description: { en: "Noise" }, sourceRef: "book", status: "unverified" }],
      });

      expect(await repos.references.listByVehicle("demo-a")).toMatchObject([
        { id: "book", kind: "book", title: "Fictional book", accessed: "2026-01-02" },
      ]);
    });
  });
});
