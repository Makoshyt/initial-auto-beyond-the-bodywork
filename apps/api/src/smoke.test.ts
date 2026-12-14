import { describe, expect, it } from "vitest";
import { API_NAME } from "./index.js";

describe("api test environment (smoke)", () => {
  it("runs under node without DOM globals", () => {
    expect(typeof process.versions.node).toBe("string");
    expect(typeof (globalThis as { window?: unknown }).window).toBe("undefined");
  });

  it("imports the API entry module", () => {
    expect(API_NAME).toBe("initial-auto-api");
  });
});
