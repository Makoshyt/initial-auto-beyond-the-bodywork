/**
 * The whole API against a real PostgreSQL: migrations, seed of the example package, the app's
 * own connection pool and `app.inject()`. Runs only when TEST_DATABASE_URL or DATABASE_URL is
 * set, in a throwaway schema dropped at the end; `public` is not touched.
 */
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { validateManifest, type IvfManifest } from "../../../packages/ivf/src/index.js";
import { API_PREFIX, buildApp } from "./app.js";
import { createMemoryRepositories, createPgRepositories } from "./catalog/repositories.js";
import type { AppConfig } from "./config.js";
import { loadMigrations, migrate } from "./db/migrate.js";
import { DEFAULT_PACKAGES_DIR, seed } from "./db/seed.js";
import { VehicleService } from "./modules/vehicles/service.js";

const url = process.env["TEST_DATABASE_URL"] || process.env["DATABASE_URL"];
if (!url) {
  console.warn("[api] PostgreSQL integration tests SKIPPED: set DATABASE_URL (or TEST_DATABASE_URL) to run them.");
}

const ORIGIN = "http://localhost:5173";
const VEHICLES = `${API_PREFIX}/vehicles`;
const VEHICLE = `${VEHICLES}/ae86-demo`;
const CONFIG: AppConfig = {
  corsOrigins: [ORIGIN],
  port: 0,
  host: "127.0.0.1",
  logLevel: "silent",
  // The limit has its own tests (security.test.ts); here it must not interfere.
  rateLimitMax: 10_000,
};

/**
 * Hostile values that would change the result or the data if concatenated into SQL. They sort
 * after every slug of the example, so as cursors they must give an empty page.
 */
const INJECTIONS = [
  "zz' OR '1'='1",
  "zz' OR 1=1 --",
  "zz'; DELETE FROM vehicle_version; --",
  "zz' UNION SELECT 1 --",
];

type App = ReturnType<typeof buildApp>;

const manifest = JSON.parse(
  readFileSync(new URL("../../../packages/ivf-examples/ae86-demo/vehicle.ivf.json", import.meta.url), "utf8"),
) as IvfManifest;

/** Same database, with every connection of the pool working in `schema`. */
function urlForSchema(base: string, schema: string): string {
  const options = encodeURIComponent(`-c search_path=${schema}`);
  return `${base}${base.includes("?") ? "&" : "?"}options=${options}`;
}

describe.skipIf(!url)("API on PostgreSQL", () => {
  // Generated here (hex only), so it is safe as an identifier.
  const schema = `test_api_${randomBytes(6).toString("hex")}`;
  let db: pg.Client;
  let app: App | undefined;

  beforeAll(async () => {
    db = new pg.Client({ connectionString: url });
    await db.connect();
    await db.query(`CREATE SCHEMA ${schema}`);
    await db.query(`SET search_path TO ${schema}`);
    await migrate(db, await loadMigrations());
    const report = await seed(db, [DEFAULT_PACKAGES_DIR]);
    expect(report.problems).toEqual([]);
    expect(report.packages).toMatchObject([{ id: "ae86-demo", errors: [] }]);

    app = buildApp({ ...CONFIG, databaseUrl: urlForSchema(url!, schema) });
    await app.ready();
  });

  afterAll(async () => {
    try {
      await app?.close();
      await db.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
    } finally {
      await db.end();
    }
  });

  async function get(path: string, headers: Record<string, string> = {}) {
    const res = await app!.inject({ method: "GET", url: path, headers });
    return { res, body: res.json() as Record<string, any> };
  }

  function expectProblem({ res, body }: Awaited<ReturnType<typeof get>>, status: number): void {
    expect(res.statusCode).toBe(status);
    expect(res.headers["content-type"]).toMatch(/^application\/problem\+json/);
    expect(body).toMatchObject({ type: "about:blank", status });
    expect(typeof body.title).toBe("string");
    expect(typeof body.detail).toBe("string");
  }

  async function rowCounts(): Promise<unknown> {
    const { rows } = await db.query(
      `SELECT (SELECT count(*)::int FROM manufacturer) AS manufacturers,
              (SELECT count(*)::int FROM vehicle_version) AS vehicles,
              (SELECT count(*)::int FROM spec) AS specs,
              (SELECT count(*)::int FROM component) AS components`,
    );
    return rows[0];
  }

  const SEEDED = {
    manufacturers: 1,
    vehicles: 1,
    specs: manifest.specs.length,
    components: manifest.components.length,
  };

  describe("endpoints", () => {
    it("GET /health checks the database", async () => {
      const { res, body } = await get("/health");
      expect(res.statusCode).toBe(200);
      expect(body).toEqual({ status: "ok" });
    });

    it("GET /vehicles/:slug returns the data of the imported package", async () => {
      const { res, body } = await get(VEHICLE);
      expect(res.statusCode).toBe(200);
      expect(body).toMatchObject({
        slug: "ae86-demo",
        name: manifest.name,
        manufacturer: { slug: "toyota", name: "Toyota" },
        model: manifest.vehicle.model,
        generation: manifest.vehicle.generation,
        years: manifest.vehicle.years,
        demonstration: true,
      });
      expect(body.specs).toEqual(
        manifest.specs.map((s) => ({
          key: s.key,
          label: s.label ?? null,
          value: s.value,
          unit: s.unit,
          sourceRef: s.sourceRef ?? null,
          status: s.status,
        })),
      );
      expect(body.systems.map((s: { id: string }) => s.id)).toEqual(manifest.systems.map((s) => s.id));
    });

    it("GET /vehicles/:slug/ivf returns a valid manifest", async () => {
      const { res, body } = await get(`${VEHICLE}/ivf`);
      expect(res.statusCode).toBe(200);
      expect(validateManifest(body).errors).toEqual([]);
      expect(body.components).toHaveLength(manifest.components.length);
    });

    it("walks every component through the cursor, without gaps or repetitions", async () => {
      const ids: string[] = [];
      let cursor: string | null = null;
      // One request per component would already be too many: the bound only stops an endless loop.
      for (let i = 0; i <= manifest.components.length; i += 1) {
        const { res, body }: Awaited<ReturnType<typeof get>> = await get(
          `${VEHICLE}/components?limit=7${cursor === null ? "" : `&cursor=${cursor}`}`,
        );
        expect(res.statusCode).toBe(200);
        ids.push(...body.items.map((c: { id: string }) => c.id));
        cursor = body.nextCursor;
        if (cursor === null) break;
      }
      expect(cursor).toBeNull();
      expect(ids).toEqual(manifest.components.map((c) => c.id).sort());
    });

    // The in-memory repositories are the reference of the contract (docs/DECISOES.md, D49).
    it.each([
      `${API_PREFIX}/manufacturers`,
      `${API_PREFIX}/manufacturers/toyota`,
      VEHICLES,
      `${VEHICLES}?manufacturer=toyota&limit=1`,
      `${VEHICLES}?manufacturer=unknown-maker`,
      `${VEHICLES}?cursor=ae86-demo`,
      VEHICLE,
      `${VEHICLE}/ivf`,
      `${VEHICLE}/components?limit=50`,
      `${VEHICLE}/components?system=engine&limit=3`,
      `${VEHICLE}/components/hood`,
      `${API_PREFIX}/components/hood`,
      `${API_PREFIX}/components/hood?vehicle=ae86-demo`,
      `${VEHICLE}/references`,
    ])("GET %s answers the same as the in-memory catalog", async (path) => {
      const reference = buildApp(CONFIG, { repositories: createMemoryRepositories([manifest]) });
      try {
        const expected = await reference.inject({ method: "GET", url: path });
        const { res, body } = await get(path);
        expect(res.statusCode).toBe(200);
        expect(body).toEqual(expected.json());
      } finally {
        await reference.close();
      }
    });
  });

  describe("errors", () => {
    it.each([
      `${VEHICLES}/unknown-car`,
      `${VEHICLES}/unknown-car/ivf`,
      `${VEHICLES}/unknown-car/components`,
      `${VEHICLES}/unknown-car/references`,
      `${VEHICLE}/components/flux-capacitor`,
      `${API_PREFIX}/components/flux-capacitor`,
      `${API_PREFIX}/manufacturers/unknown-maker`,
      `${API_PREFIX}/unknown-route`,
    ])("GET %s answers 404 as problem+json", async (path) => {
      const answer = await get(path);
      expectProblem(answer, 404);
      expect(answer.body).toMatchObject({ title: "Not Found", instance: path });
    });

    it.each(["AE86-DEMO", "ae86_demo", "-ae86", "ae86--demo", "a".repeat(65)])(
      "answers 400 for the invalid slug %s",
      async (slug) => {
        const answer = await get(`${VEHICLES}/${slug}`);
        expectProblem(answer, 400);
        expect(answer.body.errors[0]).toMatchObject({ in: "params", path: "/slug" });
      },
    );
  });

  describe("SQL injection", () => {
    it.each(INJECTIONS)("is refused at the HTTP boundary: %s", async (value) => {
      const encoded = encodeURIComponent(value);
      const inPath = await get(`${VEHICLES}/${encoded}`);
      expectProblem(inPath, 400);
      expect(inPath.body.errors[0]).toMatchObject({ in: "params", path: "/slug" });

      for (const name of ["manufacturer", "cursor"]) {
        const inQuery = await get(`${VEHICLES}?${name}=${encoded}`);
        expectProblem(inQuery, 400);
        expect(inQuery.body.errors[0]).toMatchObject({ in: "querystring", path: `/${name}` });
      }
      expect(await rowCounts()).toEqual(SEEDED);
    });

    // Slug validation stops these values before the database, so the second layer (placeholders)
    // is exercised by calling the repositories directly.
    it.each(INJECTIONS)("is a literal for PostgreSQL even without the validation: %s", async (value) => {
      const { vehicles, components, manufacturers, references } = createPgRepositories(db);
      const nothing = { items: [], nextCursor: null };

      expect(await vehicles.findBySlug(value)).toBeNull();
      expect(await vehicles.findManifest(value)).toBeNull();
      expect(await vehicles.list({ limit: 20, manufacturer: value })).toEqual(nothing);
      expect(await vehicles.list({ limit: 20, cursor: value })).toEqual(nothing);
      expect((await vehicles.findSpecs([value], ["engine.code"])).size).toBe(0);
      expect((await vehicles.findSpecs(["ae86-demo"], [value])).size).toBe(0);
      expect(await manufacturers.findBySlug(value)).toBeNull();
      expect(await manufacturers.list({ limit: 20, cursor: value })).toEqual(nothing);
      expect(await components.listByVehicle(value, { limit: 20 })).toBeNull();
      expect(await components.listByVehicle("ae86-demo", { limit: 20, system: value })).toEqual(nothing);
      expect(await components.listByVehicle("ae86-demo", { limit: 20, cursor: value })).toEqual(nothing);
      expect(await components.findById("ae86-demo", value)).toBeNull();
      expect(await components.findById(value, "hood")).toBeNull();
      expect(await components.findVehicleSlugs(value, 2)).toEqual([]);
      expect(await references.listByVehicle(value)).toBeNull();

      // The service reports it as an ordinary unknown slug.
      await expect(new VehicleService(vehicles, references).get(value)).rejects.toMatchObject({
        status: 404,
        detail: `Vehicle "${value}" was not found.`,
      });
      expect(await rowCounts()).toEqual(SEEDED);
    });

    it("does not let a comment cut the condition short", async () => {
      const { vehicles } = createPgRepositories(db);
      expect(await vehicles.findBySlug("ae86-demo")).not.toBeNull();
      expect(await vehicles.findBySlug("ae86-demo' --")).toBeNull();
    });
  });

  describe("CORS headers", () => {
    it.each([
      [VEHICLE, 200],
      [`${VEHICLES}/unknown-car`, 404],
      [`${VEHICLES}/Not_A_Slug`, 400],
    ])("let the configured origin read %s (%i)", async (path, status) => {
      const { res } = await get(path, { origin: ORIGIN });
      expect(res.statusCode).toBe(status);
      expect(res.headers["access-control-allow-origin"]).toBe(ORIGIN);
      expect(res.headers["vary"]).toMatch(/origin/i);
      expect(res.headers["access-control-allow-credentials"]).toBeUndefined();
    });

    it("are absent for any other origin", async () => {
      const { res } = await get(VEHICLE, { origin: "https://evil.example" });
      expect(res.headers["access-control-allow-origin"]).toBeUndefined();
    });

    it("answer the preflight with read-only methods", async () => {
      const res = await app!.inject({
        method: "OPTIONS",
        url: VEHICLE,
        headers: { origin: ORIGIN, "access-control-request-method": "GET" },
      });
      expect(res.statusCode).toBe(204);
      expect(res.headers["access-control-allow-origin"]).toBe(ORIGIN);
      expect(res.headers["access-control-allow-methods"]).toMatch(/GET/);
      expect(res.headers["access-control-allow-methods"]).not.toMatch(/POST|PUT|PATCH|DELETE/);
    });
  });
});
