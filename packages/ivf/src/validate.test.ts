import { describe, expect, it } from "vitest";
import { IVF_LIMITS } from "./limits.js";
import type { IvfManifest } from "./types.js";
import {
  MAX_REPORTED_ERRORS,
  isConfinedAssetPath,
  pointerToken,
  validateManifest,
  validateManifestText,
  type IvfValidationResult,
} from "./validate.js";

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

// Fictitious fixture (not real vehicle data).
const VALID: IvfManifest = {
  ivfVersion: "0.1",
  id: "example-coupe-demo",
  name: { en: "Example coupe (demo)", "pt-BR": "Cupê de exemplo (demo)" },
  vehicle: {
    manufacturer: "Example Motors",
    model: "Coupe",
    generation: "G1",
    version: "Demo",
    years: { start: 1983, end: 1987 },
  },
  specs: [
    { key: "engine.code", value: "EX-1", unit: "", status: "unverified" },
    { key: "engine.displacement", value: 1000, unit: "cm³", sourceRef: "example-manual", status: "verified" },
  ],
  systems: [
    { id: "body", kind: "body", name: { en: "Body" } },
    { id: "engine", kind: "engine", name: { en: "Engine" } },
  ],
  components: [
    {
      id: "hood",
      system: "body",
      name: { en: "Hood", "pt-BR": "Capô" },
      function: { en: "Covers the engine bay." },
      description: { en: "Fictitious description." },
      status: "unverified",
      nodeName: "Body_Hood",
      interactions: [{ type: "open", hinge: { pivot: [0, 1, 1.2], axis: "x", angleDeg: -60 } }],
    },
    {
      id: "piston-1",
      system: "engine",
      name: { en: "Piston 1" },
      function: { en: "Transfers combustion pressure to the connecting rod." },
      description: { en: "Fictitious description." },
      status: "verified",
      sourceRefs: ["example-manual"],
      nodeName: "Engine_Piston_1",
      relations: [{ type: "connects-to", target: "hood", sourceRef: "example-manual", status: "verified" }],
      failureSymptoms: [{ description: { en: "Fictitious symptom." }, sourceRef: "example-manual", status: "verified" }],
    },
  ],
  cameras: [
    { id: "front", label: { en: "Front" }, position: [4, 1.5, 4], target: [0, 0.5, 0], minDistance: 2, maxDistance: 10 },
  ],
  animations: [
    {
      id: "four-stroke",
      type: "four-stroke-cycle",
      label: { en: "Four-stroke cycle" },
      targets: ["piston-1"],
      params: { cylinders: 4, firingOrder: [1, 3, 4, 2], crankRadius: 0.04, rodLength: 0.13 },
    },
  ],
  assets: [
    { id: "body", path: "procedural:example-coupe", license: "mit-own", demonstration: true },
    { id: "engine", path: "models/engine.glb", sha256: "0".repeat(64), bytes: 1024, license: "mit-own" },
  ],
  licenses: [{ id: "mit-own", spdx: "MIT", holder: "INITIAL AUTO contributors" }],
  references: [{ id: "example-manual", kind: "manual", title: "Example service manual (fictitious)" }],
};

function mutate(change: (m: Json) => void): Json {
  const copy = structuredClone(VALID) as Json;
  change(copy);
  return copy;
}

function expectError(result: IvfValidationResult, path: string, kind?: string): void {
  expect(result.valid).toBe(false);
  expect(result.manifest).toBeUndefined();
  const match = result.errors.find((e) => e.path === path && (kind === undefined || e.kind === kind));
  expect(match, `expected error at "${path}", got ${JSON.stringify(result.errors, null, 2)}`).toBeDefined();
  expect(match!.message.length).toBeGreaterThan(0);
}

describe("validateManifest", () => {
  it("accepts a valid manifest and returns it typed", () => {
    const result = validateManifest(VALID);
    expect(result.errors).toEqual([]);
    expect(result.valid).toBe(true);
    expect(result.manifest?.id).toBe("example-coupe-demo");
  });

  it("rejects non-object values", () => {
    for (const value of [null, [], "manifest", 1, undefined]) {
      expect(validateManifest(value).valid).toBe(false);
    }
  });

  describe("schema errors carry the path of the field", () => {
    const cases: [string, (m: Json) => void, string][] = [
      ["unknown top-level property", (m) => (m.script = "alert(1)"), "/script"],
      ["missing required property", (m) => delete m.vehicle, "/vehicle"],
      ["unknown component property", (m) => (m.components[0].onClick = "x()"), "/components/0/onClick"],
      ["external asset URL", (m) => (m.assets[1].path = "https://cdn.example.com/a.glb"), "/assets/1/path"],
      ["path traversal", (m) => (m.assets[1].path = "../secret.glb"), "/assets/1/path"],
      ["javascript: URL", (m) => (m.references[0].url = "javascript:alert(1)"), "/references/0/url"],
      ["animation type not allowed", (m) => (m.animations[0].type = "script"), "/animations/0/type"],
      ["verified spec without source", (m) => delete m.specs[1].sourceRef, "/specs/1/sourceRef"],
      ["license outside policy", (m) => (m.licenses[0].spdx = "CC-BY-NC-4.0"), "/licenses/0/spdx"],
    ];
    it.each(cases)("%s", (_name, change, path) => {
      expectError(validateManifest(mutate(change)), path, "schema");
    });

    it("escapes JSON Pointer tokens", () => {
      expectError(validateManifest(mutate((m) => (m["a/b~c"] = 1))), "/a~1b~0c", "schema");
      expect(pointerToken("x/y~z")).toBe("x~1y~0z");
    });

    it("does not report the bare if/then wrapper error", () => {
      const result = validateManifest(mutate((m) => delete m.specs[1].sourceRef));
      expect(result.errors.every((e) => !e.message.includes('"then"'))).toBe(true);
    });
  });

  describe("semantic checks", () => {
    const cases: [string, (m: Json) => void, string][] = [
      ["duplicate component id", (m) => (m.components[1].id = "hood"), "/components/1/id"],
      ["duplicate system id", (m) => (m.systems[1].id = "body"), "/systems/1/id"],
      ["duplicate reference id", (m) => m.references.push({ ...m.references[0] }), "/references/1/id"],
      ["duplicate license id", (m) => m.licenses.push({ ...m.licenses[0] }), "/licenses/1/id"],
      ["duplicate asset id", (m) => (m.assets[1].id = "body"), "/assets/1/id"],
      ["duplicate camera id", (m) => m.cameras.push({ ...m.cameras[0] }), "/cameras/1/id"],
      ["duplicate animation id", (m) => m.animations.push({ ...m.animations[0] }), "/animations/1/id"],
      ["duplicate spec key", (m) => (m.specs[1].key = "engine.code"), "/specs/1/key"],
      ["duplicate nodeName", (m) => (m.components[1].nodeName = "Body_Hood"), "/components/1/nodeName"],
      ["undeclared system", (m) => (m.components[1].system = "brakes"), "/components/1/system"],
      ["relation to unknown component", (m) => (m.components[1].relations[0].target = "ghost"), "/components/1/relations/0/target"],
      ["relation to itself", (m) => (m.components[1].relations[0].target = "piston-1"), "/components/1/relations/0/target"],
      ["spec sourceRef unknown", (m) => (m.specs[1].sourceRef = "nope"), "/specs/1/sourceRef"],
      ["component sourceRefs unknown", (m) => (m.components[1].sourceRefs = ["nope"]), "/components/1/sourceRefs/0"],
      ["relation sourceRef unknown", (m) => (m.components[1].relations[0].sourceRef = "nope"), "/components/1/relations/0/sourceRef"],
      [
        "symptom sourceRef unknown",
        (m) => (m.components[1].failureSymptoms[0].sourceRef = "nope"),
        "/components/1/failureSymptoms/0/sourceRef",
      ],
      ["asset license undeclared", (m) => (m.assets[1].license = "cc0"), "/assets/1/license"],
      ["animation target unknown", (m) => (m.animations[0].targets = ["ghost"]), "/animations/0/targets/0"],
      ["end year before start", (m) => (m.vehicle.years.end = 1980), "/vehicle/years/end"],
      ["minDistance > maxDistance", (m) => (m.cameras[0].minDistance = 20), "/cameras/0/minDistance"],
      ["firingOrder length mismatch", (m) => (m.animations[0].params.firingOrder = [1, 3, 2]), "/animations/0/params/firingOrder"],
      [
        "firingOrder cylinder out of range",
        (m) => (m.animations[0].params.firingOrder = [1, 3, 5, 2]),
        "/animations/0/params/firingOrder/2",
      ],
    ];
    it.each(cases)("rejects %s", (_name, change, path) => {
      expectError(validateManifest(mutate(change)), path, "semantic");
    });

    it("reports every semantic error at once", () => {
      const result = validateManifest(
        mutate((m) => {
          m.components[1].system = "brakes";
          m.specs[1].sourceRef = "nope";
        }),
      );
      expect(result.errors.map((e) => e.path)).toEqual(
        expect.arrayContaining(["/components/1/system", "/specs/1/sourceRef"]),
      );
    });
  });

  describe("size limit", () => {
    it("rejects a manifest over 256 KB", () => {
      const big = mutate((m) => (m.history = { en: "x".repeat(4000) }));
      big.components = Array.from({ length: 80 }, (_, i) => ({
        ...big.components[0],
        id: `part-${i}`,
        nodeName: `Part_${i}`,
        description: { en: "d".repeat(4000) },
      }));
      const result = validateManifest(big);
      expectError(result, "", "size");
      expect(result.errors).toHaveLength(1);
    });

    it("honours sourceBytes", () => {
      expectError(validateManifest(VALID, { sourceBytes: IVF_LIMITS.manifestBytes + 1 }), "", "size");
      expect(validateManifest(VALID, { sourceBytes: IVF_LIMITS.manifestBytes }).valid).toBe(true);
    });
  });

  it("caps the number of reported errors", () => {
    const bad = mutate((m) => {
      for (let i = 0; i < 150; i++) m[`extra${i}`] = i;
    });
    const result = validateManifest(bad);
    expect(result.errors).toHaveLength(MAX_REPORTED_ERRORS + 1);
    expect(result.errors.at(-1)?.message).toMatch(/more error/);
  });
});

describe("validateManifestText", () => {
  it("accepts valid JSON text (with or without BOM)", () => {
    expect(validateManifestText(JSON.stringify(VALID, null, 2)).valid).toBe(true);
    expect(validateManifestText(`\uFEFF${JSON.stringify(VALID)}`).valid).toBe(true);
  });

  it("rejects malformed JSON", () => {
    expectError(validateManifestText("{ not json"), "", "json");
  });

  it("checks the byte size before parsing (multi-byte characters count)", () => {
    const text = `"${"é".repeat(IVF_LIMITS.manifestBytes / 2 + 1)}"`;
    expect(text.length).toBeLessThan(IVF_LIMITS.manifestBytes);
    expectError(validateManifestText(text), "", "size");
  });

  it("rejects __proto__ keys instead of polluting prototypes", () => {
    const text = JSON.stringify(VALID).replace('"ivfVersion"', '"__proto__":{"polluted":true},"ivfVersion"');
    const result = validateManifestText(text);
    expectError(result, "/__proto__", "schema");
    expect(({} as Json)["polluted"]).toBeUndefined();
  });
});

describe("isConfinedAssetPath", () => {
  it.each(["models/engine.glb", "a.glb", "procedural:ae86-body"])("accepts %s", (path) => {
    expect(isConfinedAssetPath(path)).toBe(true);
  });

  it.each([
    "",
    "../a.glb",
    "models/../../a.glb",
    "./a.glb",
    "/etc/a.glb",
    "models//a.glb",
    "models\\a.glb",
    "C:/a.glb",
    "https://x/a.glb",
    "%2e%2e/a.glb",
    "models/",
    "procedural:../x",
  ])("rejects %s", (path) => {
    expect(isConfinedAssetPath(path)).toBe(false);
  });
});
