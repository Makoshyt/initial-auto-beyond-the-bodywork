import { describe, expect, it } from "vitest";
import type { IvfComponent, IvfManifest } from "../../../../../packages/ivf/src/index.js";
import manifestJson from "../../../../../packages/ivf-examples/ae86-demo/vehicle.ivf.json";
import {
  clampSheetFraction,
  dragSheet,
  PANEL_MAX_VIEWPORT_FRACTION,
  SHEET_CLOSE_BELOW,
  SHEET_MIN_FRACTION,
  SHEET_SNAPS,
  settleSheet,
} from "./bottomSheet";
import { buildPartDetails, effectiveStatus } from "./partDetails";

const manifest = manifestJson as unknown as IvfManifest;

describe("buildPartDetails", () => {
  it("returns null for no selection or an unknown component", () => {
    expect(buildPartDetails(manifest, null, "en")).toBeNull();
    expect(buildPartDetails(manifest, "", "en")).toBeNull();
    expect(buildPartDetails(manifest, "rx7-rotor", "en")).toBeNull();
  });

  it("maps the package texts of a component, with numbered references", () => {
    const details = buildPartDetails(manifest, "engine-block", "en")!;
    const block = manifest.components.find((c) => c.id === "engine-block")!;
    expect(details.name).toBe(block.name.en);
    expect(details.function).toBe(block.function.en);
    expect(details.description).toBe(block.description.en);
    expect(details.systemName).toBe(manifest.systems.find((s) => s.id === block.system)!.name.en);
    expect(details.references.map((r) => r.id)).toEqual(block.sourceRefs);
    for (const reference of details.references) {
      const index = manifest.references.findIndex((r) => r.id === reference.id);
      expect(reference.number).toBe(index + 1);
    }
    expect(details.status).toBe("unverified");
  });

  it("lists relations with target names and marks selectable targets as links", () => {
    const details = buildPartDetails(manifest, "engine-block", "en")!;
    const crank = manifest.components.find((c) => c.id === "crankshaft")!;
    expect(details.relations).toHaveLength(1);
    expect(details.relations[0]).toMatchObject({
      type: "contains",
      targetId: "crankshaft",
      targetName: crank.name.en,
      selectable: true,
      status: "unverified",
    });
    expect(details.relations[0]!.reference?.id).toBe("heywood-ice-fundamentals");
    const none = buildPartDetails(manifest, "engine-block", "en", [])!;
    expect(none.relations[0]!.selectable).toBe(false);
  });

  it("lists failure symptoms with reference and status", () => {
    const details = buildPartDetails(manifest, "engine-block", "pt-BR")!;
    expect(details.symptoms).toHaveLength(1);
    expect(details.symptoms[0]!.description).toBe("Vazamento de líquido de arrefecimento ou óleo nas faces de junta.");
    expect(details.symptoms[0]!.reference?.id).toBe("toyota-4age-repair-manual");
    expect(details.symptoms[0]!.status).toBe("unverified");
  });

  it("collects every cited reference once, sorted by number", () => {
    const details = buildPartDetails(manifest, "engine-block", "en")!;
    const numbers = details.citedReferences.map((r) => r.number);
    expect(numbers).toEqual([...new Set(numbers)].sort((a, b) => a - b));
    expect(details.citedReferences.map((r) => r.id).sort()).toEqual(
      ["heywood-ice-fundamentals", "toyota-4age-repair-manual"].sort(),
    );
  });

  it("never shows verified content without a resolvable source", () => {
    const base = manifest.components.find((c) => c.id === "engine-block")!;
    const component: IvfComponent = {
      ...base,
      id: "test-part",
      status: "verified",
      sourceRefs: ["missing-ref"],
      relations: [{ type: "drives", target: "ghost-part", status: "verified" }],
      failureSymptoms: [{ description: { en: "Noise." }, status: "verified" }],
    };
    const source = { ...manifest, components: [...manifest.components, component] };
    const details = buildPartDetails(source, "test-part", "en")!;
    expect(details.status).toBe("unverified");
    expect(details.references).toEqual([]);
    expect(details.relations[0]).toMatchObject({ targetName: "ghost-part", selectable: false, status: "unverified" });
    expect(details.relations[0]!.reference).toBeUndefined();
    expect(details.symptoms[0]!.status).toBe("unverified");
    expect(details.citedReferences).toEqual([]);

    const verified = buildPartDetails(
      { ...manifest, components: [{ ...component, sourceRefs: [manifest.references[0]!.id] }] },
      "test-part",
      "en",
    )!;
    expect(verified.status).toBe("verified");
  });

  it("does not link a relation to the part itself", () => {
    const base = manifest.components.find((c) => c.id === "engine-block")!;
    const self = { ...base, relations: [{ type: "contains" as const, target: "engine-block" }] };
    const details = buildPartDetails({ ...manifest, components: [self] }, "engine-block", "en")!;
    expect(details.relations[0]!.selectable).toBe(false);
  });

  it("effectiveStatus requires both the declaration and a source", () => {
    expect(effectiveStatus("verified", true)).toBe("verified");
    expect(effectiveStatus("verified", false)).toBe("unverified");
    expect(effectiveStatus("unverified", true)).toBe("unverified");
    expect(effectiveStatus(undefined, true)).toBe("unverified");
  });
});

describe("bottom sheet rules", () => {
  it("caps the desktop panel at 35% of the viewport", () => {
    expect(PANEL_MAX_VIEWPORT_FRACTION).toBeLessThanOrEqual(0.35);
  });

  it("clamps the height between the minimum and the full snap", () => {
    expect(clampSheetFraction(2)).toBe(SHEET_SNAPS.full);
    expect(clampSheetFraction(0)).toBe(SHEET_MIN_FRACTION);
    expect(clampSheetFraction(Number.NaN)).toBe(SHEET_SNAPS.peek);
  });

  it("follows the finger: dragging down shrinks, up grows", () => {
    expect(dragSheet(0.45, 100, 1000)).toBeCloseTo(0.35);
    expect(dragSheet(0.45, -200, 1000)).toBeCloseTo(0.65);
    expect(dragSheet(0.45, 100, 0)).toBe(0.45);
    expect(dragSheet(0.45, Number.NaN, 1000)).toBe(0.45);
  });

  it("snaps to the nearest point, closes when pulled low, and honours flicks", () => {
    expect(settleSheet(0.5)).toBe("peek");
    expect(settleSheet(0.8)).toBe("full");
    expect(settleSheet(SHEET_CLOSE_BELOW - 0.01)).toBe("closed");
    expect(settleSheet(0.6, 5)).toBe("full");
    expect(settleSheet(0.8, -5)).toBe("peek");
    expect(settleSheet(0.4, -5)).toBe("closed");
    expect(settleSheet(Number.NaN)).toBe("peek");
  });
});
