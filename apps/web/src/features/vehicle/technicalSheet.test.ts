import { describe, expect, it } from "vitest";
import manifestJson from "../../../../../packages/ivf-examples/ae86-demo/vehicle.ivf.json";
import type { IvfManifest } from "../../../../../packages/ivf/src/index.js";
import { buildTechnicalSheet, formatCitation, numberReferences } from "./technicalSheet";

const manifest = manifestJson as unknown as IvfManifest;
const clone = (): IvfManifest => JSON.parse(JSON.stringify(manifest)) as IvfManifest;

describe("formatCitation", () => {
  it("joins author, title, publisher, year and locator", () => {
    expect(
      formatCitation({
        id: "x",
        kind: "book",
        title: "Internal Combustion Engine Fundamentals",
        author: "John B. Heywood",
        publisher: "McGraw-Hill",
        year: 1988,
        locator: "ch. 2",
      }),
    ).toBe("John B. Heywood. Internal Combustion Engine Fundamentals. McGraw-Hill, 1988. ch. 2.");
  });

  it("skips missing parts and does not double punctuation", () => {
    expect(formatCitation({ id: "x", kind: "other", title: "Notes (draft)" })).toBe("Notes (draft)");
  });
});

describe("numberReferences", () => {
  it("numbers references in manifest order with anchors and short labels", () => {
    const refs = numberReferences(manifest.references);
    expect(refs.map((r) => r.number)).toEqual([1, 2, 3]);
    expect(refs[0]).toMatchObject({
      id: "toyota-4age-repair-manual",
      anchor: "ref-toyota-4age-repair-manual",
    });
    expect(refs[0]!.shortLabel).toMatch(/^\[1\] 4A-GE engine repair manual/);
    expect(refs[0]).not.toHaveProperty("url");
  });
});

describe("buildTechnicalSheet", () => {
  it("keeps every declared spec with value, unit, status and numbered source", () => {
    const sheet = buildTechnicalSheet(manifest, "en");
    expect(sheet.specs).toHaveLength(manifest.specs.length);
    const displacement = sheet.specs.find((s) => s.key === "engine.displacement")!;
    expect(displacement).toMatchObject({ label: "Displacement", value: 1587, unit: "cm³", status: "unverified" });
    expect(displacement.reference?.number).toBe(1);
    const drive = sheet.specs.find((s) => s.key === "drivetrain.layout")!;
    expect(drive.reference?.number).toBe(2);
  });

  it("localizes name, labels, history and asset descriptions", () => {
    const sheet = buildTechnicalSheet(manifest, "pt-BR");
    expect(sheet.name).toBe("Toyota AE86 Sprinter Trueno 4A-GE (demonstração)");
    expect(sheet.specs.find((s) => s.key === "engine.displacement")!.label).toBe("Cilindrada");
    expect(sheet.history).toMatch(/^Cupê compacto/);
    expect(sheet.credits[0]!.description).toBe("Geometria demonstrativa — não é réplica exata");
  });

  it("links assets to their licenses and flags demonstration geometry", () => {
    const sheet = buildTechnicalSheet(manifest, "en");
    expect(sheet.demonstration).toBe(true);
    expect(sheet.credits).toEqual([
      expect.objectContaining({
        assetId: "ae86-demo-geometry",
        path: "procedural:ae86-demo",
        demonstration: true,
        license: expect.objectContaining({ spdx: "MIT", holder: "INITIAL AUTO contributors" }),
      }),
    ]);
  });

  it("never shows a value as verified without a resolvable source", () => {
    const m = clone();
    m.specs = [
      { key: "a", value: 1, unit: "mm", status: "verified" },
      { key: "b", value: 2, unit: "mm", status: "verified", sourceRef: "missing-ref" },
      { key: "c", value: 3, unit: "mm", status: "verified", sourceRef: "heywood-ice-fundamentals" },
    ];
    const sheet = buildTechnicalSheet(m, "en");
    expect(sheet.specs.map((s) => [s.key, s.status])).toEqual([
      ["a", "unverified"],
      ["b", "unverified"],
      ["c", "verified"],
    ]);
    expect(sheet.specs[0]).not.toHaveProperty("reference");
    expect(sheet.specs[2]!.reference?.number).toBe(3);
  });

  it("falls back to the spec key and manufacturer/model when texts are missing", () => {
    const m = clone();
    delete m.name;
    delete m.history;
    m.specs = [{ key: "mass.curb", value: 940, unit: "kg", status: "unverified" }];
    const sheet = buildTechnicalSheet(m, "en");
    expect(sheet.name).toBe("Toyota Sprinter Trueno");
    expect(sheet.history).toBe("");
    expect(sheet.specs[0]!.label).toBe("mass.curb");
  });
});
