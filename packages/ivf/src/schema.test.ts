import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import Ajv2020 from "ajv/dist/2020.js";
import { beforeAll, describe, expect, it } from "vitest";
import { IVF_LIMITS } from "./limits.js";

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

const SCHEMA_PATH = join(dirname(fileURLToPath(import.meta.url)), "..", "schema", "ivf-0.1.schema.json");
const schema = JSON.parse(readFileSync(SCHEMA_PATH, "utf8")) as Json;

// Fictitious fixture (not real vehicle data): exercises every section of the format.
const VALID: Json = {
  ivfVersion: "0.1",
  id: "example-coupe-demo",
  name: { en: "Example coupe (demo)", "pt-BR": "Cupê de exemplo (demo)" },
  history: { en: "Fictitious history used only by tests." },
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
    { id: "body", kind: "body", name: { en: "Body", "pt-BR": "Carroceria" } },
    { id: "engine", kind: "engine", name: { en: "Engine", "pt-BR": "Motor" } },
  ],
  components: [
    {
      id: "hood",
      system: "body",
      name: { en: "Hood", "pt-BR": "Capô" },
      function: { en: "Covers the engine bay." },
      description: { en: "Fictitious description.\nSecond line." },
      status: "unverified",
      nodeName: "Body_Hood",
      explodeOffset: [0, 0.6, 0.2],
      interactions: [
        { type: "select" },
        { type: "open", hinge: { pivot: [0, 1, 1.2], axis: "x", angleDeg: -60 } },
      ],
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
      relations: [{ type: "drives", target: "hood", sourceRef: "example-manual", status: "verified" }],
      failureSymptoms: [
        { description: { en: "Fictitious symptom." }, status: "unverified" },
        { description: { en: "Fictitious cited symptom." }, sourceRef: "example-manual", status: "verified" },
      ],
      explodeOffset: [0, 0.4, 0],
      interactions: [{ type: "isolate" }, { type: "hide" }],
    },
  ],
  cameras: [
    { id: "front", label: { en: "Front" }, mode: "exterior", position: [4, 1.5, 4], target: [0, 0.5, 0], fov: 40 },
  ],
  animations: [
    {
      id: "four-stroke",
      type: "four-stroke-cycle",
      label: { en: "Four-stroke cycle" },
      targets: ["piston-1"],
      params: { cylinders: 4, firingOrder: [1, 3, 4, 2], crankRadius: 0.04, rodLength: 0.13, cycleSeconds: 2 },
    },
    { id: "hood-open", type: "hinge", label: { en: "Open hood" }, targets: ["hood"], params: { axis: "x", angleDeg: -60 } },
  ],
  assets: [
    { id: "body-procedural", path: "procedural:example-coupe", license: "mit-own", demonstration: true },
    {
      id: "engine-glb",
      path: "models/engine/example-engine.glb",
      sha256: "0".repeat(64),
      bytes: 1024,
      license: "cc0",
      demonstration: true,
    },
  ],
  licenses: [
    { id: "mit-own", spdx: "MIT", holder: "INITIAL AUTO contributors" },
    { id: "cc0", spdx: "CC0-1.0", holder: "Example author", url: "https://creativecommons.org/publicdomain/zero/1.0/" },
  ],
  references: [
    {
      id: "example-manual",
      kind: "manual",
      title: "Example service manual (fictitious)",
      year: 1984,
      url: "https://example.org/manual?page=2#engine",
      accessed: "2026-12-13",
      locator: "Section 2",
    },
  ],
};

const MINIMAL: Json = {
  ivfVersion: "0.1",
  id: "minimal",
  vehicle: { manufacturer: "Example", model: "Minimal", generation: "1", version: "Base", years: { start: 2000 } },
  specs: [],
  systems: [{ id: "body", kind: "body", name: { en: "Body" } }],
  components: [
    {
      id: "shell",
      system: "body",
      name: { en: "Shell" },
      function: { en: "Shell." },
      description: { en: "Shell." },
      status: "unverified",
      nodeName: "Shell",
    },
  ],
  assets: [{ id: "shell", path: "procedural:shell", license: "own" }],
  licenses: [{ id: "own", spdx: "MIT", holder: "Contributors" }],
  references: [],
};

let validate: ((data: unknown) => boolean) & { errors?: { instancePath: string; keyword: string }[] | null };

beforeAll(() => {
  // strictSchema stays on (unknown keywords fail compilation); strictTypes is off because
  // if/then branches intentionally omit "type" (they apply to an already-typed object).
  const ajv = new Ajv2020({ allErrors: true, strictTypes: false });
  validate = ajv.compile(schema);
});

function mutate(base: Json, change: (m: Json) => void): Json {
  const copy = structuredClone(base);
  change(copy);
  return copy;
}

function errorPaths(manifest: Json): string[] {
  const ok = validate(manifest);
  expect(ok, "manifest should be rejected").toBe(false);
  return (validate.errors ?? []).map((e) => e.instancePath);
}

describe("IVF 0.1 JSON Schema", () => {
  it("is a valid draft 2020-12 schema", () => {
    expect(schema["$schema"]).toBe("https://json-schema.org/draft/2020-12/schema");
    const ajv = new Ajv2020({ strictTypes: false });
    expect(ajv.validateSchema(schema), JSON.stringify(ajv.errors)).toBe(true);
    expect(schema["additionalProperties"]).toBe(false);
  });

  it("accepts a complete manifest", () => {
    expect(validate(VALID), JSON.stringify(validate.errors, null, 2)).toBe(true);
  });

  it("accepts a minimal manifest (cameras and animations are optional)", () => {
    expect(validate(MINIMAL), JSON.stringify(validate.errors, null, 2)).toBe(true);
  });

  it("keeps schema limits in sync with IVF_LIMITS", () => {
    expect(schema["properties"].components.maxItems).toBe(IVF_LIMITS.components);
    expect(schema["$defs"].asset.properties.bytes.maximum).toBe(IVF_LIMITS.glbBytes);
  });

  it("uses additionalProperties false on every fixed-shape object", () => {
    for (const [name, def] of Object.entries(schema["$defs"] as Record<string, Json>)) {
      if (def["type"] === "object" && def["properties"]) {
        expect(def["additionalProperties"], name).toBe(false);
      }
    }
  });

  const rejected: [string, (m: Json) => void, string][] = [
    ["unknown top-level property", (m) => (m.script = "alert(1)"), ""],
    ["other ivfVersion", (m) => (m.ivfVersion = "0.2"), "/ivfVersion"],
    ["non-slug id", (m) => (m.id = "Example Coupe"), "/id"],
    ["vehicle without years", (m) => delete m.vehicle.years, "/vehicle"],
    ["verified spec without sourceRef", (m) => delete m.specs[1].sourceRef, "/specs/1"],
    ["invalid spec status", (m) => (m.specs[0].status = "probably"), "/specs/0/status"],
    ["unknown system kind", (m) => (m.systems[0].kind = "rocket"), "/systems/0/kind"],
    ["unknown component property", (m) => (m.components[0].onClick = "steal()"), "/components/0"],
    ["explodeOffset with 2 numbers", (m) => (m.components[0].explodeOffset = [0, 1]), "/components/0/explodeOffset"],
    ["explodeOffset with a string", (m) => (m.components[0].explodeOffset = [0, "1", 0]), "/components/0/explodeOffset/1"],
    ["name without English", (m) => (m.components[0].name = { "pt-BR": "Capô" }), "/components/0/name"],
    ["invalid locale key", (m) => (m.components[0].name.EN = "Hood"), "/components/0/name"],
    ["name too long", (m) => (m.components[0].name.en = "x".repeat(161)), "/components/0/name/en"],
    ["control character in text", (m) => (m.components[0].function.en = "a\u0000b"), "/components/0/function/en"],
    ["nodeName with spaces", (m) => (m.components[0].nodeName = "Body Hood"), "/components/0/nodeName"],
    ["open interaction without hinge", (m) => delete m.components[0].interactions[1].hinge, "/components/0/interactions/1"],
    ["unknown interaction", (m) => (m.components[0].interactions[0].type = "eval"), "/components/0/interactions/0/type"],
    ["verified component without sources", (m) => delete m.components[1].sourceRefs, "/components/1"],
    [
      "verified symptom without sourceRef",
      (m) => delete m.components[1].failureSymptoms[1].sourceRef,
      "/components/1/failureSymptoms/1",
    ],
    ["unknown relation type", (m) => (m.components[1].relations[0].type = "magic"), "/components/1/relations/0/type"],
    [
      "too many components",
      (m) => (m.components = Array.from({ length: IVF_LIMITS.components + 1 }, () => m.components[0])),
      "/components",
    ],
    ["animation type not allowed", (m) => (m.animations[0].type = "script"), "/animations/0/type"],
    ["animation with code", (m) => (m.animations[1].code = "while(true){}"), "/animations/1"],
    ["four-stroke without params", (m) => delete m.animations[0].params, "/animations/0"],
    ["unknown animation param", (m) => (m.animations[0].params.shader = "void main(){}"), "/animations/0/params"],
    ["asset path with ..", (m) => (m.assets[1].path = "../secret.glb"), "/assets/1/path"],
    ["asset path with nested ..", (m) => (m.assets[1].path = "models/../../etc.glb"), "/assets/1/path"],
    ["absolute asset path", (m) => (m.assets[1].path = "/models/engine.glb"), "/assets/1/path"],
    ["external asset URL", (m) => (m.assets[1].path = "https://cdn.example.com/engine.glb"), "/assets/1/path"],
    ["backslash asset path", (m) => (m.assets[1].path = "models\\engine.glb"), "/assets/1/path"],
    ["non-glb asset", (m) => (m.assets[1].path = "models/engine.js"), "/assets/1/path"],
    ["bad procedural id", (m) => (m.assets[0].path = "procedural:../x"), "/assets/0/path"],
    ["glb asset without sha256", (m) => delete m.assets[1].sha256, "/assets/1"],
    ["malformed sha256", (m) => (m.assets[1].sha256 = "ABC"), "/assets/1/sha256"],
    ["asset over the size limit", (m) => (m.assets[1].bytes = IVF_LIMITS.glbBytes + 1), "/assets/1/bytes"],
    ["license outside the policy", (m) => (m.licenses[1].spdx = "CC-BY-NC-4.0"), "/licenses/1/spdx"],
    ["javascript: reference URL", (m) => (m.references[0].url = "javascript:alert(1)"), "/references/0/url"],
    ["mixed-case javascript: URL", (m) => (m.references[0].url = "JavaScript:alert(1)"), "/references/0/url"],
    ["data: reference URL", (m) => (m.references[0].url = "data:text/html,<script>"), "/references/0/url"],
    ["plain http reference URL", (m) => (m.references[0].url = "http://example.org"), "/references/0/url"],
    ["URL with whitespace", (m) => (m.references[0].url = "https://example.org/a b"), "/references/0/url"],
    ["javascript: license URL", (m) => (m.licenses[1].url = "javascript:void(0)"), "/licenses/1/url"],
    ["invalid accessed date", (m) => (m.references[0].accessed = "2026-13-01"), "/references/0/accessed"],
  ];

  it.each(rejected)("rejects %s (error path names the field)", (_name, change, path) => {
    const paths = errorPaths(mutate(VALID, change));
    expect(paths).toContain(path);
  });

  it("rejects non-object manifests", () => {
    for (const value of [null, [], "manifest", 1]) {
      expect(validate(value)).toBe(false);
    }
  });
});
