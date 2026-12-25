import { describe, expect, it } from "vitest";
import { ConfigError, DEFAULT_CORS_ORIGINS, loadConfig, parseOrigin } from "./config.js";

const DB = "postgresql://user:pa55word@localhost/initial_auto";

describe("loadConfig", () => {
  it("applies defaults when only DATABASE_URL is set", () => {
    expect(loadConfig({ DATABASE_URL: DB })).toEqual({
      databaseUrl: DB,
      corsOrigins: [...DEFAULT_CORS_ORIGINS],
      port: 3000,
      host: "127.0.0.1",
      logLevel: "info",
      rateLimitMax: 100,
      docsEnabled: true,
    });
  });

  it("reads every variable", () => {
    const config = loadConfig({
      DATABASE_URL: "postgres:///initial_auto?host=/var/run/postgresql",
      CORS_ORIGINS: "https://initial.example, http://localhost:5173/ ,https://initial.example",
      PORT: "8080",
      HOST: "0.0.0.0",
      LOG_LEVEL: "WARN",
    });
    expect(config.corsOrigins).toEqual(["https://initial.example", "http://localhost:5173"]);
    expect(config.port).toBe(8080);
    expect(config.host).toBe("0.0.0.0");
    expect(config.logLevel).toBe("warn");
  });

  it("accepts an empty CORS_ORIGINS (no cross-origin access)", () => {
    expect(loadConfig({ DATABASE_URL: DB, CORS_ORIGINS: "" }).corsOrigins).toEqual([]);
  });

  it("reports every problem at once", () => {
    try {
      loadConfig({ CORS_ORIGINS: "*,ftp://x.example,https://ok.example/path", PORT: "70000", LOG_LEVEL: "loud" });
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(ConfigError);
      const problems = (error as ConfigError).problems.join("\n");
      expect(problems).toMatch(/DATABASE_URL is required/);
      expect(problems).toMatch(/'\*' is not allowed/);
      expect(problems).toMatch(/ftp:\/\/x\.example/);
      expect(problems).toMatch(/ok\.example\/path/);
      expect(problems).toMatch(/PORT/);
      expect(problems).toMatch(/LOG_LEVEL/);
    }
  });

  it.each(["abc", "0", "-1", "3000.5", "65536"])("rejects PORT=%s", (port) => {
    expect(() => loadConfig({ DATABASE_URL: DB, PORT: port })).toThrow(/PORT/);
  });

  it("reads RATE_LIMIT_MAX", () => {
    expect(loadConfig({ DATABASE_URL: DB, RATE_LIMIT_MAX: "250" }).rateLimitMax).toBe(250);
  });

  it.each(["0", "-5", "1.5", "many", "1000001"])("rejects RATE_LIMIT_MAX=%s", (max) => {
    expect(() => loadConfig({ DATABASE_URL: DB, RATE_LIMIT_MAX: max })).toThrow(/RATE_LIMIT_MAX/);
  });

  it("reads API_DOCS_ENABLED and rejects anything but true or false", () => {
    expect(loadConfig({ DATABASE_URL: DB, API_DOCS_ENABLED: "False" }).docsEnabled).toBe(false);
    expect(loadConfig({ DATABASE_URL: DB, API_DOCS_ENABLED: "true" }).docsEnabled).toBe(true);
    // A typo must not leave the page on silently.
    expect(() => loadConfig({ DATABASE_URL: DB, API_DOCS_ENABLED: "off" })).toThrow(/API_DOCS_ENABLED/);
  });

  it("never echoes DATABASE_URL (it contains credentials)", () => {
    const secretUrl = "mysql://admin:topsecret@db.internal/app";
    expect(() => loadConfig({ DATABASE_URL: secretUrl })).toThrow(ConfigError);
    try {
      loadConfig({ DATABASE_URL: secretUrl });
    } catch (error) {
      expect((error as Error).message).not.toContain("topsecret");
      expect((error as Error).message).not.toContain(secretUrl);
      expect((error as Error).message).toMatch(/postgres:\/\//);
    }
  });
});

describe("parseOrigin", () => {
  it.each([
    ["http://localhost:5173", "http://localhost:5173"],
    ["https://initial.example/", "https://initial.example"],
    ["HTTPS://Initial.Example", "https://initial.example"],
  ])("normalizes %s", (raw, expected) => {
    expect(parseOrigin(raw)).toBe(expected);
  });

  it.each(["localhost:5173", "javascript:alert(1)", "https://a.example/x", "https://u:p@a.example", "https://a.example?x=1", "*"])(
    "rejects %s",
    (raw) => {
      expect(parseOrigin(raw)).toBeNull();
    },
  );
});
