import { afterEach, describe, expect, it } from "vitest";
import {
  chooseExplorerView,
  LITE_MODE_STORAGE_KEY,
  readLitePreference,
  writeLitePreference,
} from "./renderMode";

afterEach(() => window.localStorage.clear());

describe("chooseExplorerView", () => {
  it("uses the 3D viewer only with WebGL, a healthy context and Lite mode off", () => {
    expect(chooseExplorerView({ webgl: true, contextLost: false, lite: false })).toEqual({ kind: "viewer" });
  });

  it("falls back when WebGL is unsupported, whatever the other flags", () => {
    for (const contextLost of [false, true]) {
      for (const lite of [false, true]) {
        expect(chooseExplorerView({ webgl: false, contextLost, lite })).toEqual({ kind: "fallback", reason: "unsupported" });
      }
    }
  });

  it("falls back on context loss before considering Lite mode", () => {
    expect(chooseExplorerView({ webgl: true, contextLost: true, lite: true })).toEqual({
      kind: "fallback",
      reason: "context-lost",
    });
  });

  it("falls back when the user picks Lite mode", () => {
    expect(chooseExplorerView({ webgl: true, contextLost: false, lite: true })).toEqual({ kind: "fallback", reason: "lite" });
  });
});

describe("Lite mode preference", () => {
  it("is off by default and round-trips through localStorage", () => {
    expect(readLitePreference()).toBe(false);
    writeLitePreference(true);
    expect(window.localStorage.getItem(LITE_MODE_STORAGE_KEY)).toBe("1");
    expect(readLitePreference()).toBe(true);
    writeLitePreference(false);
    expect(window.localStorage.getItem(LITE_MODE_STORAGE_KEY)).toBeNull();
    expect(readLitePreference()).toBe(false);
  });

  it("ignores unexpected stored values", () => {
    window.localStorage.setItem(LITE_MODE_STORAGE_KEY, "true");
    expect(readLitePreference()).toBe(false);
  });

  it("never throws when storage is missing or blocked", () => {
    const blocked = {
      getItem: () => {
        throw new Error("SecurityError");
      },
      setItem: () => {
        throw new Error("QuotaExceededError");
      },
      removeItem: () => {
        throw new Error("SecurityError");
      },
    };
    expect(readLitePreference(null)).toBe(false);
    expect(readLitePreference(blocked)).toBe(false);
    expect(() => writeLitePreference(true, blocked)).not.toThrow();
    expect(() => writeLitePreference(false, null)).not.toThrow();
  });
});
