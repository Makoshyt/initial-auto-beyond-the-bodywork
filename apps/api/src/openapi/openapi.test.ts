/**
 * OpenAPI contract: the document is structurally valid, describes what the API really answers,
 * matches the committed docs/api/openapi.json and is served at /api/docs unless disabled.
 */
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import Ajv2020 from "ajv/dist/2020.js";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import type { IvfManifest } from "../../../../packages/ivf/src/index.js";
import { API_PREFIX, buildApp, type BuildAppOptions } from "../app.js";
import { createMemoryRepositories } from "../catalog/repositories.js";
import type { AppConfig } from "../config.js";
import { API_VERSION, DOCS_PATH } from "./document.js";
import { generateOpenApi, OPENAPI_FILE, writeOpenApi } from "./export.js";

const ROOT = new URL("../../../../", import.meta.url);
const CONFIG: AppConfig = { corsOrigins: [], port: 0, host: "127.0.0.1", logLevel: "silent" };

let manifest: IvfManifest;
let document: Record<string, any>;

beforeAll(async () => {
  manifest = JSON.parse(await readFile(new URL("packages/ivf-examples/ae86-demo/vehicle.ivf.json", ROOT), "utf8"));
  document = JSON.parse(JSON.stringify(await generateOpenApi()));
});

const apps: { close(): Promise<unknown> }[] = [];
afterEach(async () => {
  while (apps.length > 0) await apps.pop()!.close();
});

function makeApp(config: Partial<AppConfig> = {}, options: BuildAppOptions = {}) {
  const app = buildApp({ ...CONFIG, ...config }, { repositories: createMemoryRepositories([manifest]), ...options });
  apps.push(app);
  return app;
}

/** Every operation as `[path, method, operation]`. */
function operations(): [string, string, Record<string, any>][] {
  return Object.entries(document["paths"] as Record<string, Record<string, any>>).flatMap(([url, item]) =>
    Object.entries(item).map(([method, operation]): [string, string, Record<string, any>] => [url, method, operation]),
  );
}

function makeAjv() {
  const ajv = new Ajv2020({ strict: false, allErrors: true });
  ajv.addSchema(document, "openapi.json");
  return ajv;
}

describe("OpenAPI document", () => {
  it("is OpenAPI 3.1 with the version of the package", async () => {
    const pkg = JSON.parse(await readFile(new URL("package.json", ROOT), "utf8")) as { version: string };
    expect(document["openapi"]).toBe("3.1.0");
    expect(document["info"].version).toBe(API_VERSION);
    expect(API_VERSION).toBe(pkg.version);
  });

  it("documents exactly the public read-only routes", () => {
    expect(operations().map(([url, method]) => `${method} ${url}`).sort()).toEqual(
      [
        "get /health",
        "get /api/v1/components/{id}",
        "get /api/v1/manufacturers",
        "get /api/v1/manufacturers/{slug}",
        "get /api/v1/vehicles",
        "get /api/v1/vehicles/{slug}",
        "get /api/v1/vehicles/{slug}/components",
        "get /api/v1/vehicles/{slug}/components/{componentId}",
        "get /api/v1/vehicles/{slug}/ivf",
        "get /api/v1/vehicles/{slug}/references",
      ].sort(),
    );
  });

  it("has complete operations: unique id, declared tag, path parameters and described responses", () => {
    const tags = (document["tags"] as { name: string }[]).map((tag) => tag.name);
    const ids = operations().map(([, , operation]) => operation["operationId"]);
    expect(ids.every((id) => typeof id === "string")).toBe(true);
    expect(new Set(ids).size).toBe(ids.length);

    for (const [url, , operation] of operations()) {
      expect(operation["summary"], url).toBeTruthy();
      for (const tag of operation["tags"]) expect(tags, url).toContain(tag);

      const inTemplate = [...url.matchAll(/\{(\w+)\}/g)].map((match) => match[1]);
      const pathParameters = ((operation["parameters"] ?? []) as Record<string, any>[]).filter((p) => p["in"] === "path");
      expect(pathParameters.map((p) => p["name"]).sort(), url).toEqual(inTemplate.sort());
      expect(pathParameters.every((p) => p["required"] === true), url).toBe(true);

      for (const [status, response] of Object.entries(operation["responses"] as Record<string, any>)) {
        expect(response.description, `${url} ${status}`).toBeTruthy();
        expect(response.description, `${url} ${status}`).not.toBe("Default Response");
        const media = status === "200" ? "application/json" : "application/problem+json";
        expect(Object.keys(response.content), `${url} ${status}`).toEqual([media]);
      }
      expect(Object.keys(operation["responses"]), url).toEqual(expect.arrayContaining(["200", "429", "500"]));
    }
  });

  it("has only resolvable references and valid JSON Schemas (2020-12), all of them used", () => {
    const names = Object.keys(document["components"].schemas);
    const refs = new Set([...JSON.stringify(document).matchAll(/"\$ref":"([^"]+)"/g)].map((match) => match[1]));
    expect([...refs].sort()).toEqual(names.map((name) => `#/components/schemas/${name}`).sort());

    const ajv = makeAjv();
    for (const name of names) {
      expect(ajv.validateSchema(document["components"].schemas[name]), name).toBe(true);
      expect(() => ajv.compile({ $ref: `openapi.json#/components/schemas/${name}` }), name).not.toThrow();
    }
  });

  it("matches the committed docs/api/openapi.json (run `npm run api:openapi` after changing a route)", async () => {
    expect(JSON.parse(await readFile(OPENAPI_FILE, "utf8"))).toEqual(document);
  });

  it("is written by the export script, creating the directory", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "openapi-"));
    try {
      const file = path.join(dir, "nested", "openapi.json");
      await writeOpenApi(file);
      const text = await readFile(file, "utf8");
      expect(JSON.parse(text)).toEqual(document);
      expect(text.endsWith("}\n")).toBe(true);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

describe("responses follow the document", () => {
  const cases: [string, string, number][] = [
    ["/health", "/health", 200],
    ["/api/v1/manufacturers", "/manufacturers", 200],
    ["/api/v1/manufacturers", "/manufacturers?limit=0", 400],
    ["/api/v1/manufacturers/{slug}", "/manufacturers/toyota", 200],
    ["/api/v1/manufacturers/{slug}", "/manufacturers/nope", 404],
    ["/api/v1/vehicles", "/vehicles", 200],
    ["/api/v1/vehicles/{slug}", "/vehicles/ae86-demo", 200],
    ["/api/v1/vehicles/{slug}", "/vehicles/Not_A_Slug", 400],
    ["/api/v1/vehicles/{slug}/ivf", "/vehicles/ae86-demo/ivf", 200],
    ["/api/v1/vehicles/{slug}/components", "/vehicles/ae86-demo/components", 200],
    ["/api/v1/vehicles/{slug}/components/{componentId}", "/vehicles/ae86-demo/components/$component", 200],
    ["/api/v1/components/{id}", "/components/$component", 200],
    ["/api/v1/vehicles/{slug}/references", "/vehicles/ae86-demo/references", 200],
  ];

  async function expectDocumented(app: ReturnType<typeof makeApp>, documented: string, url: string, status: number) {
    const res = await app.inject({ url });
    expect(res.statusCode).toBe(status);
    const content = document["paths"][documented].get.responses[status].content as Record<string, { schema: any }>;
    const [media, { schema }] = Object.entries(content)[0]!;
    expect(String(res.headers["content-type"]).split(";")[0]).toBe(media);
    const target = typeof schema.$ref === "string" ? { $ref: `openapi.json${schema.$ref}` } : schema;
    const validate = makeAjv().compile(target);
    validate(res.json());
    expect(validate.errors ?? []).toEqual([]);
  }

  it.each(cases)("%s: GET %s → %i", async (documented, url, status) => {
    const component = manifest.components.find((c) => c.relations?.length && c.failureSymptoms?.length)!;
    const target = url.replace("$component", component.id);
    await expectDocumented(makeApp(), documented, target === "/health" ? target : `${API_PREFIX}${target}`, status);
  });

  it("documents 409, 429 and 503 as they are answered", async () => {
    const id = manifest.components[0]!.id;
    const repositories = createMemoryRepositories([manifest, { ...manifest, id: "zz-test-copy" }]);
    await expectDocumented(makeApp({}, { repositories }), "/api/v1/components/{id}", `${API_PREFIX}/components/${id}`, 409);

    const limited = makeApp({ rateLimitMax: 1 });
    await limited.inject({ url: "/health" });
    await expectDocumented(limited, "/health", "/health", 429);

    const ping = async () => {
      throw new Error("down");
    };
    await expectDocumented(makeApp({}, { ping }), "/health", "/health", 503);
  });
});

describe(`GET ${DOCS_PATH}`, () => {
  it("serves the page with a same-origin CSP and no inline script", async () => {
    const app = makeApp();
    const page = await app.inject({ url: DOCS_PATH });
    expect(page.statusCode).toBe(200);
    expect(page.headers["content-type"]).toMatch(/^text\/html/);

    const csp = String(page.headers["content-security-policy"]);
    expect(csp).toContain("default-src 'none'");
    expect(csp).toContain("script-src 'self'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).not.toMatch(/unsafe|https?:/);
    expect(page.headers["x-content-type-options"]).toBe("nosniff");

    const scripts = [...page.body.matchAll(/<script([^>]*)>([^<]*)<\/script>/g)];
    expect(scripts.length).toBeGreaterThan(0);
    for (const [, attributes, inline] of scripts) {
      expect(inline!.trim()).toBe("");
      const src = /src="([^"]+)"/.exec(attributes!)![1]!;
      expect(src.startsWith(`${DOCS_PATH}/`)).toBe(true);
      expect((await app.inject({ url: src })).statusCode, src).toBe(200);
    }
  });

  it("serves the same document as JSON and leaves the CSP of the catalog unchanged", async () => {
    const app = makeApp();
    const res = await app.inject({ url: `${DOCS_PATH}/json` });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual(document);

    const catalog = await app.inject({ url: `${API_PREFIX}/vehicles` });
    expect(catalog.headers["content-security-policy"]).not.toContain("script-src");
  });

  it("is absent when docsEnabled is false", async () => {
    const app = makeApp({ docsEnabled: false });
    for (const url of [DOCS_PATH, `${DOCS_PATH}/`, `${DOCS_PATH}/json`, `${DOCS_PATH}/yaml`]) {
      const res = await app.inject({ url });
      expect(res.statusCode, url).toBe(404);
      expect(res.headers["content-type"], url).toMatch(/^application\/problem\+json/);
    }
    expect((await app.inject({ url: `${API_PREFIX}/vehicles` })).statusCode).toBe(200);
  });
});
