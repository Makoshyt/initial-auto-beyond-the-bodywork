import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import type { IvfManifest } from "../../../packages/ivf/src/index.js";
import { API_PREFIX, buildApp, type BuildAppOptions } from "./app.js";
import { InvalidPackageError } from "./catalog/memoryCatalog.js";
import { createMemoryRepositories, type Repositories } from "./catalog/repositories.js";
import type { AppConfig } from "./config.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const MANIFEST_TEXT = readFileSync(join(ROOT, "packages/ivf-examples/ae86-demo/vehicle.ivf.json"), "utf8");

function loadManifest(): IvfManifest {
  return JSON.parse(MANIFEST_TEXT) as IvfManifest;
}

/** Second valid package: same content under another id (only for pagination tests). */
function secondManifest(): IvfManifest {
  const copy = loadManifest();
  copy.id = "zz-test-copy";
  return copy;
}

const CONFIG: AppConfig = {
  corsOrigins: ["http://localhost:5173"],
  port: 0,
  host: "127.0.0.1",
  logLevel: "silent",
};

const apps: { close(): Promise<unknown> }[] = [];

function makeApp(options: BuildAppOptions = {}, config: AppConfig = CONFIG) {
  const app = buildApp(config, { repositories: createMemoryRepositories([loadManifest()]), ...options });
  apps.push(app);
  return app;
}

afterEach(async () => {
  while (apps.length > 0) await apps.pop()!.close();
});

async function getJson(app: ReturnType<typeof makeApp>, url: string, headers: Record<string, string> = {}) {
  const res = await app.inject({ method: "GET", url, headers });
  return { res, body: res.json() as Record<string, any> };
}

describe("GET /api/v1/vehicles/:slug", () => {
  it("returns the ae86-demo vehicle with its technical sheet and systems", async () => {
    const manifest = loadManifest();
    const { res, body } = await getJson(makeApp(), `${API_PREFIX}/vehicles/ae86-demo`);

    expect(res.statusCode).toBe(200);
    expect(res.headers["content-type"]).toMatch(/^application\/json/);
    expect(body.slug).toBe("ae86-demo");
    expect(body.manufacturer).toEqual({ slug: "toyota", name: "Toyota" });
    expect(body.model).toBe(manifest.vehicle.model);
    expect(body.generation).toBe("AE86");
    expect(body.years).toEqual({ start: manifest.vehicle.years.start, end: manifest.vehicle.years.end ?? null });
    expect(body.demonstration).toBe(true);
    expect(body.name.en).toMatch(/demonstration/i);
    expect(body.history.en).toBe(manifest.history?.en);

    expect(body.specs).toHaveLength(manifest.specs.length);
    for (const [i, spec] of manifest.specs.entries()) {
      expect(body.specs[i]).toEqual({
        key: spec.key,
        label: spec.label ?? null,
        value: spec.value,
        unit: spec.unit,
        sourceRef: spec.sourceRef ?? null,
        status: spec.status,
      });
    }

    expect(body.systems.map((s: { id: string }) => s.id)).toEqual(manifest.systems.map((s) => s.id));
    const total = body.systems.reduce((sum: number, s: { componentCount: number }) => sum + s.componentCount, 0);
    expect(total).toBe(manifest.components.length);
  });

  it("only fills garage key specs that the package declares (nothing invented)", async () => {
    const { body } = await getJson(makeApp(), `${API_PREFIX}/vehicles/ae86-demo`);
    expect(body.keySpecs.engine.value).toBe("4A-GE");
    expect(body.keySpecs.engine.status).toBe("unverified");
    expect(body.keySpecs.drivetrain.key).toBe("drivetrain.layout");
    expect(body.keySpecs).not.toHaveProperty("power");
    expect(body.keySpecs).not.toHaveProperty("torque");
    expect(body.keySpecs).not.toHaveProperty("weight");
  });

  it("answers 404 as problem+json for an unknown vehicle", async () => {
    const { res, body } = await getJson(makeApp(), `${API_PREFIX}/vehicles/unknown-car`);
    expect(res.statusCode).toBe(404);
    expect(res.headers["content-type"]).toMatch(/^application\/problem\+json/);
    expect(body).toMatchObject({
      type: "about:blank",
      title: "Not Found",
      status: 404,
      instance: `${API_PREFIX}/vehicles/unknown-car`,
    });
    expect(body.detail).toContain("unknown-car");
  });

  it.each(["AE86-DEMO", "ae86_demo", "-ae86", "a".repeat(65)])("rejects the invalid slug %s with 400", async (slug) => {
    const { res, body } = await getJson(makeApp(), `${API_PREFIX}/vehicles/${slug}`);
    expect(res.statusCode).toBe(400);
    expect(res.headers["content-type"]).toMatch(/^application\/problem\+json/);
    expect(body.status).toBe(400);
    expect(body.errors[0].in).toBe("params");
    expect(body.errors[0].path).toBe("/slug");
  });
});

describe("GET /api/v1/vehicles", () => {
  it("lists the available vehicles with the garage fields", async () => {
    const { res, body } = await getJson(makeApp(), `${API_PREFIX}/vehicles`);
    expect(res.statusCode).toBe(200);
    expect(body.nextCursor).toBeNull();
    expect(body.items).toHaveLength(1);
    const [vehicle] = body.items;
    expect(vehicle.slug).toBe("ae86-demo");
    expect(vehicle.keySpecs.engine.value).toBe("4A-GE");
    // The summary does not carry the full sheet.
    expect(vehicle).not.toHaveProperty("specs");
    expect(vehicle).not.toHaveProperty("history");
  });

  it("paginates by slug cursor", async () => {
    const app = makeApp({ repositories: createMemoryRepositories([secondManifest(), loadManifest()]) });

    const first = await getJson(app, `${API_PREFIX}/vehicles?limit=1`);
    expect(first.body.items.map((v: { slug: string }) => v.slug)).toEqual(["ae86-demo"]);
    expect(first.body.nextCursor).toBe("ae86-demo");

    const second = await getJson(app, `${API_PREFIX}/vehicles?limit=1&cursor=ae86-demo`);
    expect(second.body.items.map((v: { slug: string }) => v.slug)).toEqual(["zz-test-copy"]);
    expect(second.body.nextCursor).toBeNull();
  });

  it("filters by manufacturer slug", async () => {
    const app = makeApp();
    expect((await getJson(app, `${API_PREFIX}/vehicles?manufacturer=toyota`)).body.items).toHaveLength(1);
    expect((await getJson(app, `${API_PREFIX}/vehicles?manufacturer=mazda`)).body.items).toHaveLength(0);
  });

  it.each([
    ["limit=0", "/limit"],
    ["limit=51", "/limit"],
    ["limit=abc", "/limit"],
    ["cursor=Not%20A%20Slug", "/cursor"],
    ["unexpected=1", "/unexpected"],
  ])("rejects ?%s with 400 problem+json", async (query, path) => {
    const { res, body } = await getJson(makeApp(), `${API_PREFIX}/vehicles?${query}`);
    expect(res.statusCode).toBe(400);
    expect(res.headers["content-type"]).toMatch(/^application\/problem\+json/);
    expect(body).toMatchObject({ type: "about:blank", title: "Bad Request", status: 400 });
    expect(body.instance).toBe(`${API_PREFIX}/vehicles`);
    expect(body.errors[0]).toMatchObject({ in: "querystring", path });
  });
});

describe("manufacturers", () => {
  it("lists manufacturers derived from the catalog", async () => {
    const { res, body } = await getJson(makeApp(), `${API_PREFIX}/manufacturers`);
    expect(res.statusCode).toBe(200);
    expect(body).toEqual({ items: [{ slug: "toyota", name: "Toyota", vehicleCount: 1 }], nextCursor: null });
  });

  it("returns one manufacturer or 404", async () => {
    const app = makeApp();
    expect((await getJson(app, `${API_PREFIX}/manufacturers/toyota`)).body).toEqual({
      slug: "toyota",
      name: "Toyota",
      vehicleCount: 1,
    });
    const missing = await getJson(app, `${API_PREFIX}/manufacturers/mazda`);
    expect(missing.res.statusCode).toBe(404);
    expect(missing.res.headers["content-type"]).toMatch(/^application\/problem\+json/);
  });
});

describe("components", () => {
  it("lists components sorted by id, paginated and filterable by system", async () => {
    const manifest = loadManifest();
    const app = makeApp();
    const sortedIds = manifest.components.map((c) => c.id).sort();

    const page = await getJson(app, `${API_PREFIX}/vehicles/ae86-demo/components?limit=5`);
    expect(page.res.statusCode).toBe(200);
    expect(page.body.items.map((c: { id: string }) => c.id)).toEqual(sortedIds.slice(0, 5));
    expect(page.body.nextCursor).toBe(sortedIds[4]);

    const next = await getJson(app, `${API_PREFIX}/vehicles/ae86-demo/components?limit=5&cursor=${sortedIds[4]}`);
    expect(next.body.items[0].id).toBe(sortedIds[5]);

    const engine = await getJson(app, `${API_PREFIX}/vehicles/ae86-demo/components?system=engine&limit=50`);
    const engineIds = manifest.components.filter((c) => c.system === "engine").map((c) => c.id).sort();
    expect(engine.body.items.map((c: { id: string }) => c.id)).toEqual(engineIds);
    expect(engine.body.items.every((c: { system: string }) => c.system === "engine")).toBe(true);
  });

  it("returns a component with relations, symptoms, references and statuses", async () => {
    const manifest = loadManifest();
    const source = manifest.components.find((c) => (c.relations?.length ?? 0) > 0 && (c.failureSymptoms?.length ?? 0) > 0)!;
    const { res, body } = await getJson(makeApp(), `${API_PREFIX}/vehicles/ae86-demo/components/${source.id}`);

    expect(res.statusCode).toBe(200);
    expect(body.id).toBe(source.id);
    expect(body.system).toBe(source.system);
    expect(body.name).toEqual(source.name);
    expect(body.function).toEqual(source.function);
    expect(body.description).toEqual(source.description);
    expect(body.nodeName).toBe(source.nodeName);
    expect(body.sourceRefs).toEqual(source.sourceRefs ?? []);
    expect(body.relations).toHaveLength(source.relations!.length);
    expect(body.relations[0]).toMatchObject({ type: source.relations![0]!.type, target: source.relations![0]!.target });
    expect(body.failureSymptoms).toHaveLength(source.failureSymptoms!.length);
    for (const item of [...body.relations, ...body.failureSymptoms]) {
      expect(["verified", "unverified"]).toContain(item.status);
      expect(item).toHaveProperty("sourceRef");
    }
  });

  it("answers 404 for unknown vehicles and components", async () => {
    const app = makeApp();
    expect((await getJson(app, `${API_PREFIX}/vehicles/nope/components`)).res.statusCode).toBe(404);
    const missing = await getJson(app, `${API_PREFIX}/vehicles/ae86-demo/components/flux-capacitor`);
    expect(missing.res.statusCode).toBe(404);
    expect(missing.body.detail).toContain("flux-capacitor");
  });

  it("rejects an invalid component id with 400", async () => {
    const { res, body } = await getJson(makeApp(), `${API_PREFIX}/vehicles/ae86-demo/components/Bad_Id`);
    expect(res.statusCode).toBe(400);
    expect(body.errors[0]).toMatchObject({ in: "params", path: "/componentId" });
  });
});

describe("references", () => {
  it("lists the references of a vehicle sorted by id", async () => {
    const manifest = loadManifest();
    const { res, body } = await getJson(makeApp(), `${API_PREFIX}/vehicles/ae86-demo/references`);
    expect(res.statusCode).toBe(200);
    expect(body.items.map((r: { id: string }) => r.id)).toEqual(manifest.references.map((r) => r.id).sort());
    const heywood = body.items.find((r: { id: string }) => r.id === "heywood-ice-fundamentals");
    expect(heywood).toMatchObject({ kind: "book", year: 1988, url: null, accessed: null });
  });

  it("answers 404 for an unknown vehicle", async () => {
    expect((await getJson(makeApp(), `${API_PREFIX}/vehicles/nope/references`)).res.statusCode).toBe(404);
  });
});

describe("cross-cutting behavior", () => {
  it("answers unknown routes with 404 problem+json", async () => {
    const { res, body } = await getJson(makeApp(), "/api/v1/does-not-exist?x=1");
    expect(res.statusCode).toBe(404);
    expect(res.headers["content-type"]).toMatch(/^application\/problem\+json/);
    expect(body).toMatchObject({ status: 404, title: "Not Found", instance: "/api/v1/does-not-exist" });
  });

  it("hides internal errors behind a generic 500 problem", async () => {
    const lines: string[] = [];
    const base = createMemoryRepositories([loadManifest()]);
    const failing: Repositories = {
      ...base,
      vehicles: {
        ...base.vehicles,
        list: base.vehicles.list.bind(base.vehicles),
        findSpecs: base.vehicles.findSpecs.bind(base.vehicles),
        findBySlug: async () => {
          throw new Error("relation \"vehicles\" does not exist (SELECT secret_column FROM vehicles)");
        },
      },
    };
    const app = makeApp({ repositories: failing, logStream: { write: (l) => void lines.push(l) } }, { ...CONFIG, logLevel: "error" });
    const { res, body } = await getJson(app, `${API_PREFIX}/vehicles/ae86-demo`);

    expect(res.statusCode).toBe(500);
    expect(res.headers["content-type"]).toMatch(/^application\/problem\+json/);
    expect(body).toEqual({
      type: "about:blank",
      title: "Internal Server Error",
      status: 500,
      detail: "An unexpected error occurred.",
      instance: `${API_PREFIX}/vehicles/ae86-demo`,
    });
    expect(JSON.stringify(body)).not.toContain("secret_column");
    // The failure is logged for operators (structured, at error level).
    expect(lines.some((l) => JSON.parse(l).msg === "request failed")).toBe(true);
  });

  it("allows only the configured CORS origins", async () => {
    const app = makeApp();
    const allowed = await app.inject({
      method: "GET",
      url: `${API_PREFIX}/vehicles`,
      headers: { origin: "http://localhost:5173" },
    });
    expect(allowed.headers["access-control-allow-origin"]).toBe("http://localhost:5173");

    const denied = await app.inject({
      method: "GET",
      url: `${API_PREFIX}/vehicles`,
      headers: { origin: "https://evil.example" },
    });
    expect(denied.headers["access-control-allow-origin"]).toBeUndefined();
  });

  it("sends no CORS headers when no origin is configured", async () => {
    const app = makeApp({}, { ...CONFIG, corsOrigins: [] });
    const res = await app.inject({
      method: "GET",
      url: `${API_PREFIX}/vehicles`,
      headers: { origin: "http://localhost:5173" },
    });
    expect(res.statusCode).toBe(200);
    expect(res.headers["access-control-allow-origin"]).toBeUndefined();
  });

  it("writes structured logs without headers, cookies, client IP or query strings", async () => {
    const lines: string[] = [];
    const app = makeApp({ logStream: { write: (l) => void lines.push(l) } }, { ...CONFIG, logLevel: "info" });
    const res = await app.inject({
      method: "GET",
      url: `${API_PREFIX}/vehicles?limit=5`,
      headers: {
        authorization: "Bearer super-secret-token",
        cookie: "session=abc123secret",
        "x-forwarded-for": "203.0.113.7",
      },
    });
    expect(res.statusCode).toBe(200);

    const entries = lines.map((l) => JSON.parse(l) as Record<string, any>);
    const incoming = entries.find((e) => e.msg === "incoming request");
    expect(incoming?.req).toEqual({ method: "GET", path: `${API_PREFIX}/vehicles` });
    const completed = entries.find((e) => e.msg === "request completed");
    expect(completed?.res).toEqual({ statusCode: 200 });

    const all = lines.join("\n");
    for (const forbidden of [
      "super-secret-token",
      "abc123secret",
      "203.0.113.7",
      "127.0.0.1",
      "remoteAddress",
      "limit=5",
      "authorization",
      "cookie",
    ]) {
      expect(all, forbidden).not.toContain(forbidden);
    }
  });
});

describe("app factory", () => {
  it("rejects invalid IVF packages before serving them", () => {
    const broken = loadManifest() as unknown as Record<string, unknown>;
    broken["script"] = "alert(1)";
    expect(() => createMemoryRepositories([broken])).toThrow(InvalidPackageError);
  });

  it("rejects duplicated vehicle ids", () => {
    expect(() => createMemoryRepositories([loadManifest(), loadManifest()])).toThrow(/duplicate vehicle id/);
  });

  it("requires a database URL when no repositories are injected", () => {
    expect(() => buildApp(CONFIG)).toThrow(/databaseUrl/);
  });

  it("creates a PostgreSQL-backed app lazily (no connection until the first query)", async () => {
    const app = buildApp({ ...CONFIG, databaseUrl: "postgresql://localhost/initial_auto_never_used" });
    apps.push(app);
    await app.ready();
    expect(app.printRoutes()).toContain("vehicles");
  });
});
