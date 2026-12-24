/** Catalog endpoints: IVF manifest, component by id, vehicle references and health. */
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { validateManifest, type IvfManifest } from "../../../packages/ivf/src/index.js";
import { API_PREFIX, buildApp, type BuildAppOptions } from "./app.js";
import { canonicalManifest } from "./catalog/canonicalManifest.js";
import { createMemoryRepositories } from "./catalog/repositories.js";
import type { AppConfig } from "./config.js";

const MANIFEST_TEXT = readFileSync(
  new URL("../../../packages/ivf-examples/ae86-demo/vehicle.ivf.json", import.meta.url),
  "utf8",
);
const CONFIG: AppConfig = { corsOrigins: [], port: 0, host: "127.0.0.1", logLevel: "silent" };

function example(id = "ae86-demo"): IvfManifest {
  return { ...(JSON.parse(MANIFEST_TEXT) as IvfManifest), id };
}

const apps: { close(): Promise<unknown> }[] = [];
afterEach(async () => {
  while (apps.length > 0) await apps.pop()!.close();
});

async function get(url: string, manifests: IvfManifest[] = [example()], options: BuildAppOptions = {}) {
  const app = buildApp(CONFIG, { repositories: createMemoryRepositories(manifests), ...options });
  apps.push(app);
  const res = await app.inject({ method: "GET", url });
  return { res, body: res.json() as Record<string, any> };
}

function expectProblem({ res, body }: Awaited<ReturnType<typeof get>>, status: number): void {
  expect(res.statusCode).toBe(status);
  expect(res.headers["content-type"]).toMatch(/^application\/problem\+json/);
  expect(body.status).toBe(status);
}

describe("GET /api/v1/vehicles/:slug/ivf", () => {
  it("returns a complete and valid manifest", async () => {
    const { res, body } = await get(`${API_PREFIX}/vehicles/ae86-demo/ivf`);
    expect(res.statusCode).toBe(200);
    expect(validateManifest(body).errors).toEqual([]);
    // Nothing is lost by the response serialization.
    expect(body).toEqual(canonicalManifest(example()));
    expect(body.cameras).toEqual(example().cameras);
    expect(body.animations).toEqual(example().animations);
  });

  it("answers 404 for an unknown vehicle and 400 for an invalid slug", async () => {
    expectProblem(await get(`${API_PREFIX}/vehicles/nope/ivf`), 404);
    expectProblem(await get(`${API_PREFIX}/vehicles/Not_A_Slug/ivf`), 400);
  });
});

describe("canonicalManifest", () => {
  it("drops empty optional lists and defaults, and makes missing relation statuses explicit", () => {
    const manifest = example();
    const [first, second] = manifest.components as [IvfManifest["components"][0], IvfManifest["components"][0]];
    first.relations = [{ type: "contains", target: second.id }];
    first.sourceRefs = [];
    first.status = "unverified";
    first.interactions = [];
    manifest.cameras = [];
    manifest.assets[0]!.demonstration = false;

    const canonical = canonicalManifest(manifest);
    expect(canonical.components[0]).not.toHaveProperty("sourceRefs");
    expect(canonical.components[0]).not.toHaveProperty("interactions");
    expect(canonical.components[0]!.relations).toEqual([{ type: "contains", target: second.id, status: "unverified" }]);
    expect(canonical).not.toHaveProperty("cameras");
    expect(canonical.assets[0]).not.toHaveProperty("demonstration");
    expect(validateManifest(canonical).errors).toEqual([]);
    expect(canonicalManifest(canonical)).toEqual(canonical);
  });
});

describe("GET /api/v1/components/:id", () => {
  const source = example().components.find((c) => c.relations?.length && c.failureSymptoms?.length)!;
  const url = `${API_PREFIX}/components/${source.id}`;

  it("returns the component with its vehicle, relations and symptoms", async () => {
    const { res, body } = await get(url);
    expect(res.statusCode).toBe(200);
    expect(body).toMatchObject({ id: source.id, vehicle: "ae86-demo", system: source.system });
    expect(body.relations).toHaveLength(source.relations!.length);
    expect(body.failureSymptoms).toHaveLength(source.failureSymptoms!.length);
  });

  it("asks for the vehicle when the id is ambiguous", async () => {
    const both = [example(), example("zz-test-copy")];
    const ambiguous = await get(url, both);
    expectProblem(ambiguous, 409);
    expect(ambiguous.body.title).toBe("Conflict");
    expect((await get(`${url}?vehicle=zz-test-copy`, both)).body.vehicle).toBe("zz-test-copy");
  });

  it("answers 404 for unknown components and vehicles", async () => {
    expectProblem(await get(`${API_PREFIX}/components/flux-capacitor`), 404);
    expectProblem(await get(`${url}?vehicle=nope`), 404);
  });

  it.each(["Bad_Id", `${source.id}?vehicle=Bad_Slug`, `${source.id}?other=1`])("rejects %s with 400", async (path) => {
    expectProblem(await get(`${API_PREFIX}/components/${path}`), 400);
  });
});

describe("GET /api/v1/vehicles/:slug", () => {
  it("includes every reference cited by the specs", async () => {
    const { body } = await get(`${API_PREFIX}/vehicles/ae86-demo`);
    const ids = body.references.map((r: { id: string }) => r.id);
    expect(ids).toEqual(example().references.map((r) => r.id).sort());
    for (const spec of body.specs) if (spec.sourceRef !== null) expect(ids).toContain(spec.sourceRef);
  });
});

describe("GET /health", () => {
  it("answers ok when the data source responds", async () => {
    const { res, body } = await get("/health", [example()], { ping: async () => undefined });
    expect(res.statusCode).toBe(200);
    expect(res.headers["cache-control"]).toBe("no-store");
    expect(body).toEqual({ status: "ok" });
  });

  it("answers a generic 503 problem when the data source fails", async () => {
    const failed = await get("/health", [example()], {
      ping: async () => {
        throw new Error("connect ECONNREFUSED /secret/socket");
      },
    });
    expectProblem(failed, 503);
    expect(failed.res.body).not.toContain("secret");
  });
});
