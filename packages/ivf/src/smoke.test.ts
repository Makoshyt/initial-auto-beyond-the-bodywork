import { describe, expect, it } from "vitest";
import { IVF_VERSION } from "./index.js";

describe("ivf test environment (smoke)", () => {
  it("runs under node without DOM globals", () => {
    expect(typeof (globalThis as { document?: unknown }).document).toBe("undefined");
  });

  it("exposes the IVF version", () => {
    expect(IVF_VERSION).toBe("0.1");
  });
});
