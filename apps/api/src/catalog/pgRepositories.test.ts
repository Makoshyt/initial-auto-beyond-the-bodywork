/**
 * PostgreSQL repositories against a fake `Queryable`: checks that user input only ever
 * travels as a bound parameter and that rows are mapped to records correctly.
 * (The same queries run on a real database in ../db/migrate.integration.test.ts.)
 */
import { describe, expect, it } from "vitest";
import type { Queryable } from "../shared/db.js";
import { createPgRepositories } from "./repositories.js";

interface Call {
  text: string;
  values: unknown[];
}

function fakeDb(results: unknown[][]): Queryable & { calls: Call[] } {
  const calls: Call[] = [];
  return {
    calls,
    async query(text: string, values: unknown[] = []) {
      calls.push({ text, values });
      return { rows: results.shift() ?? [] };
    },
  };
}

const HOSTILE = "x'; DROP TABLE vehicles; --";

describe("PostgreSQL repositories", () => {
  it("bind user input as parameters, never in the SQL text", async () => {
    const db = fakeDb([]);
    const repos = createPgRepositories(db);

    await repos.manufacturers.findBySlug(HOSTILE);
    await repos.manufacturers.list({ limit: 20, cursor: HOSTILE });
    await repos.vehicles.findBySlug(HOSTILE);
    await repos.vehicles.list({ limit: 20, cursor: HOSTILE, manufacturer: HOSTILE });
    await repos.vehicles.findSpecs([HOSTILE], ["engine.code"]);
    await repos.vehicles.findManifest(HOSTILE);
    await repos.components.findVehicleSlugs(HOSTILE, 2);
    await repos.components.listByVehicle(HOSTILE, { limit: 20 });
    await repos.components.findById(HOSTILE, HOSTILE);
    await repos.references.listByVehicle(HOSTILE);

    expect(db.calls.length).toBeGreaterThanOrEqual(10);
    for (const call of db.calls) {
      expect(call.text).not.toContain("DROP TABLE");
      expect(call.text).toMatch(/\$1/);
      expect(JSON.stringify(call.values)).toContain("DROP TABLE");
    }
  });

  it("fetch limit + 1 rows and derive the next cursor", async () => {
    const rows = ["a-car", "b-car", "c-car"].map((slug) => ({
      slug,
      name: null,
      model: "M",
      generation: "G",
      version: "V",
      year_start: 1990,
      year_end: null,
      demonstration: false,
      manufacturer_slug: "maker",
      manufacturer_name: "Maker",
    }));
    const db = fakeDb([rows]);
    const page = await createPgRepositories(db).vehicles.list({ limit: 2 });

    expect(db.calls[0]!.values).toEqual([null, null, 3]);
    expect(page.items.map((v) => v.slug)).toEqual(["a-car", "b-car"]);
    expect(page.nextCursor).toBe("b-car");
    expect(page.items[0]).toMatchObject({ yearStart: 1990, yearEnd: null, manufacturer: { slug: "maker", name: "Maker" } });
  });

  it("maps numeric spec values (returned as strings by pg) back to numbers", async () => {
    const vehicle = {
      slug: "ae86-demo",
      name: { en: "Demo" },
      history: null,
      model: "M",
      generation: "G",
      version: "V",
      year_start: 1983,
      year_end: 1987,
      demonstration: true,
      manufacturer_slug: "toyota",
      manufacturer_name: "Toyota",
    };
    const specs = [
      { key: "engine.displacement", label: null, value_text: null, value_number: "1587", unit: "cm³", status: "unverified", source_ref: "manual" },
      { key: "engine.code", label: null, value_text: "4A-GE", value_number: null, unit: "", status: "unverified", source_ref: null },
    ];
    const systems = [{ id: "engine", kind: "engine", name: { en: "Engine" }, description: null, component_count: "12" }];
    const record = await createPgRepositories(fakeDb([[vehicle], specs, systems])).vehicles.findBySlug("ae86-demo");

    expect(record?.specs).toEqual([
      { key: "engine.displacement", label: null, value: 1587, unit: "cm³", sourceRef: "manual", status: "unverified" },
      { key: "engine.code", label: null, value: "4A-GE", unit: "", sourceRef: null, status: "unverified" },
    ]);
    expect(record?.systems[0]?.componentCount).toBe(12);
    expect(record?.yearEnd).toBe(1987);
  });

  it("return null for a missing vehicle without querying dependent tables", async () => {
    const db = fakeDb([[]]);
    const repos = createPgRepositories(db);
    expect(await repos.components.listByVehicle("missing", { limit: 20 })).toBeNull();
    expect(db.calls).toHaveLength(1);
  });

  it("default missing relation statuses to unverified", async () => {
    const component = {
      pk: 7,
      id: "crankshaft",
      system: "engine",
      name: { en: "Crankshaft" },
      status: "unverified",
      function: { en: "f" },
      description: { en: "d" },
      node_name: "Engine_Crank",
    };
    const relations = [{ type: "drives", target: "camshaft", description: null, source_ref: null, status: null }];
    const db = fakeDb([[component], [{ slug: "book" }], relations, []]);
    const record = await createPgRepositories(db).components.findById("ae86-demo", "crankshaft");

    expect(record?.sourceRefs).toEqual(["book"]);
    expect(record?.relations[0]?.status).toBe("unverified");
    expect(record?.failureSymptoms).toEqual([]);
    // Dependent queries use the internal key, never request input.
    expect(db.calls.slice(1).every((c) => c.values[0] === 7)).toBe(true);
  });
});
