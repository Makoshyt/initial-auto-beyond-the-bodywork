import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { IVF_LIMITS, validateManifestText } from "../packages/ivf/src/index.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const DOC = join(ROOT, "docs/ivf/SPEC.md");
const text = existsSync(DOC) ? readFileSync(DOC, "utf8") : "";

type Defs = Record<string, { properties?: Record<string, { enum?: string[] }> }>;
const schema = JSON.parse(readFileSync(join(ROOT, "packages/ivf/schema/ivf-0.1.schema.json"), "utf8")) as {
  properties: { ivfVersion: { const: string } };
  $defs: Defs;
};
const defs = schema.$defs;
const enumOf = (def: string, prop: string): string[] => defs[def]?.properties?.[prop]?.enum ?? [];

/** Content of the "## <title>" section up to the next level-2 heading. */
function section(title: string): string {
  return text.split(new RegExp(`^## ${title}`, "m"))[1]?.split(/^## /m)[0] ?? "";
}

describe("docs/ivf/SPEC.md", () => {
  it("exists", () => {
    expect(existsSync(DOC)).toBe(true);
  });

  it.each([
    "Package structure",
    "Validation",
    "Versioning",
    "Security rules",
    "Annotated example",
    "Adding a vehicle via pull request",
  ])("has section '%s'", (title) => {
    expect(text).toMatch(new RegExp(`^## ${title}`, "m"));
  });

  it("states the version accepted by the schema", () => {
    expect(schema.properties.ivfVersion.const).toBe("0.1");
    expect(text).toContain(`ivfVersion: "${schema.properties.ivfVersion.const}"`);
  });

  it.each([
    ["system", "kind"],
    ["relation", "type"],
    ["interaction", "type"],
    ["camera", "mode"],
    ["animation", "type"],
    ["license", "spdx"],
    ["reference", "kind"],
  ])("documents every %s.%s value of the schema", (def, prop) => {
    const values = enumOf(def, prop);
    expect(values.length).toBeGreaterThan(0);
    for (const value of values) expect(text).toContain(`\`${value}\``);
  });

  it("documents the limits used by the code", () => {
    expect(IVF_LIMITS.manifestBytes).toBe(262144);
    expect(text).toContain(String(IVF_LIMITS.manifestBytes));
    expect(text).toContain(String(IVF_LIMITS.glbBytes));
    expect(text).toContain(`1–${IVF_LIMITS.components}`);
  });

  it("covers the declarative security rules", () => {
    const security = section("Security rules");
    expect(security).toMatch(/no scripts/i);
    expect(security).toMatch(/javascript:/);
    expect(security).toMatch(/https:\/\//);
    expect(security).toMatch(/sha256/);
    expect(security).toMatch(/symbolic links/);
  });

  it("has an annotated example that is a valid IVF manifest once comments are removed", () => {
    const block = section("Annotated example").match(/```jsonc\n([\s\S]*?)\n```/)?.[1];
    expect(block).toBeDefined();
    expect(block).toMatch(/^\s*\/\/ /m);
    const json = (block ?? "")
      .split("\n")
      .filter((line) => !/^\s*\/\//.test(line))
      .join("\n");
    const result = validateManifestText(json);
    expect(result.errors).toEqual([]);
    expect(result.valid).toBe(true);
  });

  it("gives a pull request guide with validation command and checklist", () => {
    const guide = section("Adding a vehicle via pull request");
    expect(guide).toContain("npm run ivf:validate");
    expect(guide).toContain("Demonstration geometry — not an exact replica");
    expect((guide.match(/^\s*- \[ \] /gm) ?? []).length).toBeGreaterThanOrEqual(5);
  });

  it("does not present percentages or market figures", () => {
    expect(text).not.toMatch(/\d+(?:[.,]\d+)?\s*%/);
    expect(text).not.toMatch(/\b(?:million|billion)\b/i);
  });
});
