import { describe, expect, it } from "vitest";
import {
  IVF_LIMITS,
  isConfinedAssetPath,
  validateManifest,
  validateManifestText,
  type IvfValidationResult,
} from "../../packages/ivf/src/index.js";
import {
  EXAMPLE_TEXT,
  INVALID_CASES,
  buildInvalid,
  loadExample,
  oversizedManifestText,
  paddedExampleText,
  utf8Bytes,
} from "./fixtures.js";

function paths(result: IvfValidationResult): string[] {
  return result.errors.map((e) => e.path);
}

describe("IVF validator — ae86-demo example", () => {
  it("accepts the example text with no errors", () => {
    const result = validateManifestText(EXAMPLE_TEXT);
    expect(result.errors).toEqual([]);
    expect(result.valid).toBe(true);
    expect(result.manifest?.id).toBe("ae86-demo");
  });

  it("accepts the parsed example object", () => {
    const result = validateManifest(loadExample());
    expect(result.errors).toEqual([]);
    expect(result.valid).toBe(true);
  });

  it("keeps the example far below the manifest size limit", () => {
    expect(utf8Bytes(EXAMPLE_TEXT)).toBeLessThan(IVF_LIMITS.manifestBytes);
  });
});

describe("IVF validator — invalid manifests are rejected with the error path", () => {
  it.each(INVALID_CASES.map((c) => [c.name, c] as const))("%s", (_name, testCase) => {
    const { manifest, path } = buildInvalid(testCase);

    for (const result of [validateManifest(manifest), validateManifestText(JSON.stringify(manifest))]) {
      expect(result.valid).toBe(false);
      expect(result.manifest).toBeUndefined();
      expect(paths(result)).toContain(path);
      const error = result.errors.find((e) => e.path === path)!;
      expect(error.kind).toBe(testCase.kind);
      expect(error.message).toMatch(testCase.message);
    }
  });

  it("rejects every invalid case only for the broken rule (no unrelated paths)", () => {
    for (const testCase of INVALID_CASES) {
      const { manifest, path } = buildInvalid(testCase);
      const result = validateManifest(manifest);
      for (const errorPath of paths(result)) {
        // Ajv may report a oneOf/pattern pair on the same value; nothing outside it.
        expect(errorPath === path || errorPath.startsWith(`${path}/`), `${testCase.name}: ${errorPath}`).toBe(true);
      }
    }
  });
});

describe("IVF validator — asset path confinement", () => {
  it.each(["../x.glb", "models/../../x.glb", "/etc/x.glb", "..\\x.glb", "C:/x.glb", "file:x.glb", "a//b.glb", "./x.glb"])(
    "rejects %s lexically",
    (assetPath) => {
      expect(isConfinedAssetPath(assetPath)).toBe(false);
    },
  );

  it.each(["x.glb", "models/body.glb", "procedural:ae86-demo"])("accepts %s", (assetPath) => {
    expect(isConfinedAssetPath(assetPath)).toBe(true);
  });
});

describe("IVF validator — URL schemes", () => {
  it.each([
    "javascript:alert(1)",
    "JAVASCRIPT:alert(1)",
    " javascript:alert(1)",
    "data:text/html,<script>alert(1)</script>",
    "file:///etc/passwd",
    "http://example.org/manual",
    "https://example.org/a b",
  ])("rejects reference url %j", (url) => {
    const manifest = loadExample();
    manifest.references[0]!.url = url;
    const result = validateManifest(manifest);
    expect(result.valid).toBe(false);
    expect(paths(result)).toContain("/references/0/url");
  });

  it("accepts an https reference url", () => {
    const manifest = loadExample();
    manifest.references[0]!.url = "https://example.org/manual#section-2";
    expect(validateManifest(manifest).errors).toEqual([]);
  });
});

describe("IVF validator — manifest size limit", () => {
  it("accepts a manifest of exactly the limit", () => {
    const text = paddedExampleText(IVF_LIMITS.manifestBytes);
    expect(utf8Bytes(text)).toBe(IVF_LIMITS.manifestBytes);
    expect(validateManifestText(text).valid).toBe(true);
  });

  it("rejects a manifest text one byte above the limit before parsing", () => {
    const text = oversizedManifestText();
    const result = validateManifestText(text);
    expect(result.valid).toBe(false);
    expect(result.errors).toEqual([
      {
        path: "",
        kind: "size",
        message: `manifest has ${IVF_LIMITS.manifestBytes + 1} bytes; the limit is ${IVF_LIMITS.manifestBytes} bytes`,
      },
    ]);
  });

  it("rejects an oversized text even when it is not valid JSON (size is checked first)", () => {
    const result = validateManifestText("{".repeat(IVF_LIMITS.manifestBytes + 1));
    expect(result.errors.map((e) => e.kind)).toEqual(["size"]);
  });

  it("rejects an oversized object measured by its serialization", () => {
    const manifest = loadExample() as unknown as Record<string, unknown>;
    manifest["padding"] = "x".repeat(IVF_LIMITS.manifestBytes);
    const result = validateManifest(manifest);
    expect(result.valid).toBe(false);
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]).toMatchObject({ path: "", kind: "size" });
  });

  it("honours the declared source size", () => {
    const result = validateManifest(loadExample(), { sourceBytes: IVF_LIMITS.manifestBytes + 1 });
    expect(result.errors.map((e) => e.kind)).toEqual(["size"]);
  });
});

describe("IVF validator — malformed input", () => {
  it("reports invalid JSON at the root", () => {
    const result = validateManifestText('{"ivfVersion": "0.1",');
    expect(result.valid).toBe(false);
    expect(result.errors[0]).toMatchObject({ path: "", kind: "json" });
  });

  it.each([null, 42, "manifest", []])("rejects the non-object value %j", (value) => {
    const result = validateManifest(value);
    expect(result.valid).toBe(false);
    expect(result.errors.length).toBeGreaterThan(0);
  });
});
