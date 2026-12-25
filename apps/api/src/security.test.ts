/**
 * Error contract (RFC 9457), security headers, CORS allow-list and rate limit.
 * Everything runs through `app.inject()`: no port, database or network.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import { API_PREFIX, buildApp } from "./app.js";
import { createMemoryRepositories } from "./catalog/repositories.js";
import type { AppConfig } from "./config.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const MANIFEST_TEXT = readFileSync(join(ROOT, "packages/ivf-examples/ae86-demo/vehicle.ivf.json"), "utf8");
const ORIGIN = "http://localhost:5173";
const VEHICLES = `${API_PREFIX}/vehicles`;

const CONFIG: AppConfig = { corsOrigins: [ORIGIN], port: 0, host: "127.0.0.1", logLevel: "silent" };

type App = ReturnType<typeof buildApp>;
type Response = Awaited<ReturnType<App["inject"]>>;

const apps: App[] = [];

function makeApp(overrides: Partial<AppConfig> = {}): App {
  const app = buildApp(
    { ...CONFIG, ...overrides },
    { repositories: createMemoryRepositories([JSON.parse(MANIFEST_TEXT)]) },
  );
  apps.push(app);
  return app;
}

/** The catalog is read-only, so body handling is exercised through a test-only route. */
function makeAppWithBodyRoute(): App {
  const app = makeApp();
  app.post(
    "/test/echo",
    { schema: { body: { type: "object", required: ["name"], properties: { name: { type: "string" } } } } },
    async () => ({ ok: true }),
  );
  return app;
}

afterEach(async () => {
  vi.unstubAllEnvs();
  while (apps.length > 0) await apps.pop()!.close();
});

function expectProblem(res: Response, status: number): Record<string, any> {
  expect(res.statusCode).toBe(status);
  expect(res.headers["content-type"]).toMatch(/^application\/problem\+json/);
  const body = res.json() as Record<string, any>;
  expect(body.type).toBe("about:blank");
  expect(body.status).toBe(status);
  expect(typeof body.title).toBe("string");
  expect(typeof body.detail).toBe("string");
  expect(body).not.toHaveProperty("stack");
  return body;
}

describe("error contract", () => {
  it("answers 400 and 404 with the same problem structure", async () => {
    const app = makeApp();
    expectProblem(await app.inject({ url: `${VEHICLES}?limit=0` }), 400);
    expectProblem(await app.inject({ url: `${VEHICLES}/unknown-car` }), 404);
    expectProblem(await app.inject({ url: "/nowhere" }), 404);
  });

  it.each(["%zz", "a".repeat(300)])("answers URLs refused by the router with 400 (%s)", async (param) => {
    const res = await makeApp().inject({ url: `${VEHICLES}/${param}` });
    const body = expectProblem(res, 400);
    expect(body.detail).not.toContain(param);
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
  });

  it("answers body errors as problems", async () => {
    const app = makeAppWithBodyRoute();
    const post = (contentType: string, payload: string) =>
      app.inject({ method: "POST", url: "/test/echo", headers: { "content-type": contentType }, payload });

    expect((await post("application/json", '{"name":"x"}')).statusCode).toBe(200);
    expect(expectProblem(await post("application/xml", "<a/>"), 415).title).toBe("Unsupported Media Type");
    expectProblem(await post("application/json", "{broken"), 400);
    expectProblem(await post("application/json", JSON.stringify({ name: "x".repeat(20_000) })), 413);
    expect(expectProblem(await post("application/json", "{}"), 400).errors[0].in).toBe("body");
  });

  it("answers 404 for a write to an unknown path, whatever its media type", async () => {
    const res = await makeApp().inject({
      method: "POST",
      url: VEHICLES,
      headers: { "content-type": "application/xml" },
      payload: "<a/>",
    });
    expectProblem(res, 404);
  });

  it.each(["production", "development"])("never exposes internals of a failure (NODE_ENV=%s)", async (env) => {
    vi.stubEnv("NODE_ENV", env);
    const app = makeApp();
    app.get("/test/boom", async () => {
      throw Object.assign(new Error("connect to secret-host failed"), { statusCode: 502 });
    });
    const res = await app.inject({ url: "/test/boom" });
    expect(expectProblem(res, 500).detail).toBe("An unexpected error occurred.");
    expect(res.body).not.toContain("secret-host");
    expect(res.body).not.toContain("security.test");
  });
});

describe("security headers", () => {
  it.each([`${VEHICLES}/ae86-demo`, `${VEHICLES}?limit=0`, "/nowhere"])("are sent by %s", async (url) => {
    const { headers } = await makeApp().inject({ url });
    expect(headers["content-security-policy"]).toContain("default-src 'none'");
    expect(headers["content-security-policy"]).toContain("frame-ancestors 'none'");
    expect(headers["x-content-type-options"]).toBe("nosniff");
    expect(headers["strict-transport-security"]).toBeDefined();
    expect(headers["x-powered-by"]).toBeUndefined();
  });
});

describe("CORS", () => {
  const preflight = (app: App, origin: string) =>
    app.inject({ method: "OPTIONS", url: VEHICLES, headers: { origin, "access-control-request-method": "GET" } });

  it("answers the preflight of an allowed origin with read-only methods", async () => {
    const res = await preflight(makeApp(), ORIGIN);
    expect(res.statusCode).toBe(204);
    expect(res.headers["access-control-allow-origin"]).toBe(ORIGIN);
    expect(res.headers["access-control-allow-methods"]).toMatch(/GET/);
    expect(res.headers["access-control-allow-methods"]).not.toMatch(/POST|PUT|PATCH|DELETE/);
    expect(res.headers["access-control-allow-credentials"]).toBeUndefined();
  });

  it.each(["https://evil.example", "http://localhost:5173.evil.example", "http://localhost:51730", "null"])(
    "gives no access to %s",
    async (origin) => {
      const app = makeApp();
      expect((await preflight(app, origin)).headers["access-control-allow-origin"]).toBeUndefined();
      const res = await app.inject({ url: VEHICLES, headers: { origin } });
      expect(res.headers["access-control-allow-origin"]).toBeUndefined();
    },
  );
});

describe("rate limit", () => {
  it("defaults to 100 requests per minute", async () => {
    const app = makeApp();
    const first = await app.inject({ url: VEHICLES });
    expect(String(first.headers["x-ratelimit-limit"])).toBe("100");
    for (let i = 1; i < 100; i += 1) expect((await app.inject({ url: VEHICLES })).statusCode).toBe(200);
    expectProblem(await app.inject({ url: VEHICLES }), 429);
  });

  it("answers 429 as a problem that browsers of allowed origins can read", async () => {
    const app = makeApp({ rateLimitMax: 1 });
    const headers = { origin: ORIGIN };
    expect((await app.inject({ url: VEHICLES, headers })).statusCode).toBe(200);
    const res = await app.inject({ url: VEHICLES, headers });
    expect(expectProblem(res, 429).title).toBe("Too Many Requests");
    expect(Number(res.headers["retry-after"])).toBeGreaterThan(0);
    expect(res.headers["access-control-allow-origin"]).toBe(ORIGIN);
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
  });

  it("counts unknown paths together with the catalog routes", async () => {
    const app = makeApp({ rateLimitMax: 2 });
    expectProblem(await app.inject({ url: "/nowhere" }), 404);
    expect((await app.inject({ url: VEHICLES })).statusCode).toBe(200);
    expectProblem(await app.inject({ url: "/elsewhere" }), 429);
    expectProblem(await app.inject({ url: VEHICLES }), 429);
  });

  it("keeps one counter per socket address and ignores X-Forwarded-For", async () => {
    const app = makeApp({ rateLimitMax: 1 });
    const from = (remoteAddress: string, forwarded: string) =>
      app.inject({ url: VEHICLES, remoteAddress, headers: { "x-forwarded-for": forwarded } });
    expect((await from("192.0.2.1", "198.51.100.1")).statusCode).toBe(200);
    expect((await from("192.0.2.1", "198.51.100.2")).statusCode).toBe(429);
    expect((await from("192.0.2.2", "198.51.100.1")).statusCode).toBe(200);
  });
});
