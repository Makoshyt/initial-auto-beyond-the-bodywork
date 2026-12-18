import { describe, expect, it } from "vitest";
import manifest from "../../../../packages/ivf-examples/ae86-demo/vehicle.ivf.json";
import {
  registryFromModules,
  resolveIvfPackage,
  STATIC_IVF_REGISTRY,
  StaticIvfRepository,
  staticIvfRepository,
} from "./staticIvfRepository";
import { toVehicleSummary, type VehicleRepository } from "./vehicleRepository";

const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

function withId(id: string): Record<string, unknown> {
  const copy = clone(manifest) as { id: string };
  copy.id = id;
  return copy as unknown as Record<string, unknown>;
}

describe("STATIC_IVF_REGISTRY (import.meta.glob)", () => {
  it("discovers the bundled example packages keyed by directory", () => {
    expect(Object.keys(STATIC_IVF_REGISTRY)).toEqual(["ae86-demo"]);
    expect((STATIC_IVF_REGISTRY["ae86-demo"] as { id: string }).id).toBe("ae86-demo");
  });

  it("is frozen", () => {
    expect(Object.isFrozen(STATIC_IVF_REGISTRY)).toBe(true);
  });
});

describe("registryFromModules", () => {
  it("maps manifest paths to vehicle ids and ignores other files or invalid slugs", () => {
    const registry = registryFromModules({
      "../../../../packages/ivf-examples/ae86-demo/vehicle.ivf.json": 1,
      "../../../../packages/ivf-examples/Bad_Dir/vehicle.ivf.json": 2,
      "../../../../packages/ivf-examples/x/other.json": 3,
      "../../../../packages/somewhere/y/vehicle.ivf.json": 4,
    });
    expect(registry).toEqual({ "ae86-demo": 1 });
  });
});

describe("resolveIvfPackage", () => {
  it("returns the validated manifest", () => {
    const lookup = resolveIvfPackage("ae86-demo", STATIC_IVF_REGISTRY);
    expect(lookup.status).toBe("ok");
    if (lookup.status === "ok") expect(lookup.manifest.vehicle.generation).toBe("AE86");
  });

  it.each([undefined, "", "AE86", "../ae86-demo", "constructor", "__proto__", "toString"])(
    "reports %s as not found",
    (id) => {
      expect(resolveIvfPackage(id, STATIC_IVF_REGISTRY).status).toBe("not-found");
    },
  );

  it("rejects schema failures, hostile asset paths and id mismatches", () => {
    expect(resolveIvfPackage("broken", { broken: { ivfVersion: "0.1", id: "broken" } }).status).toBe("invalid");

    const hostile = withId("hostile") as { assets: Array<{ path: string }> };
    hostile.assets[0]!.path = "https://example.invalid/model.glb";
    expect(resolveIvfPackage("hostile", { hostile }).status).toBe("invalid");

    const mismatch = resolveIvfPackage("other-car", { "other-car": clone(manifest) });
    expect(mismatch.status).toBe("invalid");
    if (mismatch.status === "invalid") expect(mismatch.errors[0]).toMatchObject({ path: "/id", kind: "semantic" });
  });
});

describe("StaticIvfRepository", () => {
  it("implements VehicleRepository with the bundled packages by default", async () => {
    const repo: VehicleRepository = staticIvfRepository;
    const list = await repo.listVehicles();
    expect(list.map((v) => v.id)).toEqual(["ae86-demo"]);
    const lookup = await repo.getVehicle("ae86-demo");
    expect(lookup.status).toBe("ok");
    expect(await repo.getVehicle("rx7-fd")).toEqual({ status: "not-found", vehicleId: "rx7-fd" });
  });

  it("lists only valid packages, sorted by manufacturer, model and id", async () => {
    const b = withId("b-car") as { vehicle: { manufacturer: string; model: string } };
    b.vehicle.manufacturer = "Alpha";
    const repo = new StaticIvfRepository({
      "ae86-demo": clone(manifest),
      "b-car": b,
      broken: { ivfVersion: "0.1", id: "broken" },
      mismatch: clone(manifest),
    });
    const list = await repo.listVehicles();
    expect(list.map((v) => v.id)).toEqual(["b-car", "ae86-demo"]);
    expect((await repo.getVehicle("broken")).status).toBe("invalid");
    expect((await repo.getVehicle("mismatch")).status).toBe("invalid");
  });

  it("validates each package once and caches the result", async () => {
    const repo = new StaticIvfRepository({ "ae86-demo": clone(manifest) });
    const first = await repo.getVehicle("ae86-demo");
    const second = await repo.getVehicle("ae86-demo");
    expect(second).toBe(first);
  });

  it("does not cache unknown ids", async () => {
    const repo = new StaticIvfRepository({});
    for (let i = 0; i < 3; i += 1) await repo.getVehicle(`unknown-${i}`);
    expect((repo as unknown as { cache: Map<string, unknown> }).cache.size).toBe(0);
  });
});

describe("toVehicleSummary", () => {
  it("keeps garage specs with unit, source and status and never invents missing values", async () => {
    const lookup = await staticIvfRepository.getVehicle("ae86-demo");
    if (lookup.status !== "ok") throw new Error("example should be valid");
    const summary = toVehicleSummary(lookup.manifest);
    expect(summary).toMatchObject({
      id: "ae86-demo",
      demonstration: true,
      vehicle: { manufacturer: "Toyota", generation: "AE86" },
    });
    expect(summary.keySpecs.engine).toMatchObject({ key: "engine.code", value: "4A-GE", status: "unverified" });
    expect(summary.keySpecs.drivetrain?.key).toBe("drivetrain.layout");
    for (const spec of Object.values(summary.keySpecs)) {
      expect(spec).toHaveProperty("unit");
      expect(spec).toHaveProperty("status");
      // Every spec comes from the manifest itself.
      expect(lookup.manifest.specs).toContain(spec);
    }
    const declared = new Set(lookup.manifest.specs.map((s) => s.key));
    if (!declared.has("engine.power")) expect(summary.keySpecs.power).toBeUndefined();
  });
});
