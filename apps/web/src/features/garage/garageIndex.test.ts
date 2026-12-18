import { describe, expect, it } from "vitest";
import manifest from "../../../../../packages/ivf-examples/ae86-demo/vehicle.ivf.json";
import type { IvfManifest } from "../../../../../packages/ivf/src/index.js";
import { toVehicleSummary, type VehicleSummary } from "../../data/vehicleRepository";
import { formatIndexNumber, formatSpecText, toGarageEntries, toGarageEntry } from "./garageIndex";

const summary = toVehicleSummary(manifest as unknown as IvfManifest);

describe("formatIndexNumber", () => {
  it.each([
    [1, "01"],
    [9, "09"],
    [12, "12"],
    [120, "120"],
    [0, "01"],
  ])("%d → %s", (n, expected) => {
    expect(formatIndexNumber(n)).toBe(expected);
  });
});

describe("formatSpecText", () => {
  it("joins value and unit only when there is a unit", () => {
    expect(formatSpecText({ value: "4A-GE", unit: "" })).toBe("4A-GE");
    expect(formatSpecText({ value: 1.6, unit: "L" })).toBe("1.6 L");
  });
});

describe("toGarageEntry", () => {
  it("maps the AE86 summary without inventing values", () => {
    const entry = toGarageEntry(summary, 1, "en");
    expect(entry).toEqual({
      id: "ae86-demo",
      number: "01",
      name: "Toyota AE86 Sprinter Trueno 4A-GE (demonstration)",
      manufacturer: "Toyota",
      generation: "AE86",
      engine: { text: "4A-GE", status: "unverified" },
      years: { start: 1983, end: 1987 },
      demonstration: true,
      href: "/garage/ae86-demo",
    });
  });

  it("localizes the name and falls back to manufacturer + model", () => {
    expect(toGarageEntry(summary, 1, "pt-BR").name).toBe("Toyota AE86 Sprinter Trueno 4A-GE (demonstração)");
    const { name: _name, ...unnamed } = summary;
    expect(toGarageEntry(unnamed as VehicleSummary, 1, "en").name).toBe("Toyota Sprinter Trueno");
  });

  it("omits the engine when the package does not declare it", () => {
    expect(toGarageEntry({ ...summary, keySpecs: {} }, 1, "en")).not.toHaveProperty("engine");
  });

  it("numbers entries in repository order", () => {
    const second = { ...summary, id: "zz-demo" };
    expect(toGarageEntries([summary, second], "en").map((e) => [e.number, e.href])).toEqual([
      ["01", "/garage/ae86-demo"],
      ["02", "/garage/zz-demo"],
    ]);
  });
});
