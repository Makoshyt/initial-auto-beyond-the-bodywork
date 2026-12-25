/**
 * Unit tests of the domain services with hand-written fake repositories: no HTTP, no SQL
 * and no IVF package, only the rules of each service. All data is fictional.
 */
import { describe, expect, it, vi } from "vitest";
import type { IvfManifest } from "../../../packages/ivf/src/index.js";
import type { ComponentRecord, ComponentRepository } from "./modules/components/repository.js";
import { ComponentService } from "./modules/components/service.js";
import type { ManufacturerRepository } from "./modules/manufacturers/repository.js";
import { ManufacturerService } from "./modules/manufacturers/service.js";
import type { ReferenceRecord, ReferenceRepository } from "./modules/references/repository.js";
import { ReferenceService } from "./modules/references/service.js";
import { KEY_SPEC_KEYS } from "./modules/vehicles/dto.js";
import type { SpecRecord, VehicleDetailRecord, VehicleRepository } from "./modules/vehicles/repository.js";
import { VehicleService } from "./modules/vehicles/service.js";
import { ConflictError, NotFoundError } from "./shared/errors.js";

function vehicle(slug: string, specs: SpecRecord[] = []): VehicleDetailRecord {
  return {
    slug,
    name: { en: `Name of ${slug}` },
    manufacturer: { slug: "maker", name: "Maker" },
    model: "Model",
    generation: "G1",
    version: "Base",
    yearStart: 1990,
    yearEnd: null,
    demonstration: true,
    history: null,
    specs,
    systems: [{ id: "engine", kind: "engine", name: { en: "Engine" }, description: null, componentCount: 2 }],
  };
}

function spec(key: string, value: number | string): SpecRecord {
  return { key, label: null, value, unit: "u", sourceRef: null, status: "unverified" };
}

const REFERENCE: ReferenceRecord = {
  id: "book",
  kind: "book",
  title: "Fictional book",
  author: null,
  publisher: null,
  year: 2000,
  url: null,
  accessed: null,
  locator: "p. 1",
};

const COMPONENT: ComponentRecord = {
  id: "rod",
  system: "engine",
  name: { en: "Rod" },
  status: "unverified",
  function: { en: "Function" },
  description: { en: "Description" },
  nodeName: "Rod",
  sourceRefs: ["book"],
  relations: [{ type: "drives", target: "crank", description: null, sourceRef: null, status: "unverified" }],
  failureSymptoms: [{ description: { en: "Noise" }, sourceRef: "book", status: "unverified" }],
};

/** Fakes that find nothing; each test overrides only what it needs. */
function fakeVehicles(overrides: Partial<VehicleRepository> = {}) {
  return {
    list: vi.fn<VehicleRepository["list"]>(async () => ({ items: [], nextCursor: null })),
    findBySlug: vi.fn<VehicleRepository["findBySlug"]>(async () => null),
    findSpecs: vi.fn<VehicleRepository["findSpecs"]>(async () => new Map()),
    findManifest: vi.fn<VehicleRepository["findManifest"]>(async () => null),
    ...overrides,
  };
}

function fakeReferences(records: ReferenceRecord[] | null = null) {
  return { listByVehicle: vi.fn<ReferenceRepository["listByVehicle"]>(async () => records) };
}

function fakeComponents(overrides: Partial<ComponentRepository> = {}) {
  return {
    listByVehicle: vi.fn<ComponentRepository["listByVehicle"]>(async () => null),
    findById: vi.fn<ComponentRepository["findById"]>(async () => null),
    findVehicleSlugs: vi.fn<ComponentRepository["findVehicleSlugs"]>(async () => []),
    ...overrides,
  };
}

async function rejection(promise: Promise<unknown>): Promise<unknown> {
  return promise.then(
    () => expect.fail("the promise should have been rejected"),
    (error: unknown) => error,
  );
}

async function expectNotFound(promise: Promise<unknown>, ...mentions: string[]): Promise<void> {
  const error = await rejection(promise);
  expect(error).toBeInstanceOf(NotFoundError);
  expect((error as NotFoundError).status).toBe(404);
  for (const text of mentions) expect((error as NotFoundError).detail).toContain(`"${text}"`);
}

describe("VehicleService", () => {
  it("lists a page giving each vehicle only its own key specs", async () => {
    const repository = fakeVehicles({
      list: vi.fn(async () => ({ items: [vehicle("car-a"), vehicle("car-b")], nextCursor: "car-b" })),
      findSpecs: vi.fn(async () => new Map([["car-b", [spec("performance.power", 2), spec("engine.power", 1)]]])),
    });
    const query = { limit: 2, cursor: "car", manufacturer: "maker" };
    const page = await new VehicleService(repository, fakeReferences()).list(query);

    expect(repository.list).toHaveBeenCalledExactlyOnceWith(query);
    expect(repository.findSpecs).toHaveBeenCalledExactlyOnceWith(["car-a", "car-b"], KEY_SPEC_KEYS);
    expect(page.nextCursor).toBe("car-b");
    expect(page.items.map((v) => v.slug)).toEqual(["car-a", "car-b"]);
    // Nothing is filled in for a vehicle without declared specs.
    expect(page.items[0]!.keySpecs).toEqual({});
    // The preferred key wins, whatever the order of the records.
    expect(page.items[1]!.keySpecs).toEqual({ power: spec("engine.power", 1) });
    expect(page.items[0]).not.toHaveProperty("specs");
  });

  it("returns the vehicle with its specs, systems and references", async () => {
    const record = vehicle("car-a", [spec("engine.code", "X1"), spec("engine.bore", 80.5)]);
    const repository = fakeVehicles({ findBySlug: vi.fn(async () => record) });
    const references = fakeReferences([REFERENCE]);
    const dto = await new VehicleService(repository, references).get("car-a");

    expect(repository.findBySlug).toHaveBeenCalledExactlyOnceWith("car-a");
    expect(references.listByVehicle).toHaveBeenCalledExactlyOnceWith("car-a");
    expect(dto).toMatchObject({ slug: "car-a", years: { start: 1990, end: null }, demonstration: true });
    expect(dto.specs).toEqual(record.specs);
    expect(dto.systems).toEqual(record.systems);
    expect(dto.references).toEqual([REFERENCE]);
    expect(dto.keySpecs).toEqual({ engine: spec("engine.code", "X1") });
  });

  it("does not expose record fields that are outside the contract", async () => {
    const record = { ...vehicle("car-a"), internalId: 42 };
    const service = new VehicleService(fakeVehicles({ findBySlug: vi.fn(async () => record) }), fakeReferences([]));
    expect(await service.get("car-a")).not.toHaveProperty("internalId");
  });

  it("answers an empty list when the references are missing", async () => {
    const repository = fakeVehicles({ findBySlug: vi.fn(async () => vehicle("car-a")) });
    expect((await new VehicleService(repository, fakeReferences(null)).get("car-a")).references).toEqual([]);
  });

  it("throws NotFoundError for an unknown vehicle, without looking for its references", async () => {
    const references = fakeReferences([REFERENCE]);
    await expectNotFound(new VehicleService(fakeVehicles(), references).get("nope"), "nope");
    expect(references.listByVehicle).not.toHaveBeenCalled();
  });

  it("returns the manifest or throws NotFoundError", async () => {
    const manifest = { id: "car-a" } as IvfManifest;
    const repository = fakeVehicles({ findManifest: vi.fn(async (slug) => (slug === "car-a" ? manifest : null)) });
    const service = new VehicleService(repository, fakeReferences());
    expect(await service.getManifest("car-a")).toBe(manifest);
    await expectNotFound(service.getManifest("nope"), "nope");
  });

  it("does not disguise a repository failure as a missing vehicle", async () => {
    const failure = new Error("connection lost");
    const repository = fakeVehicles({ findBySlug: vi.fn(async () => Promise.reject(failure)) });
    expect(await rejection(new VehicleService(repository, fakeReferences()).get("car-a"))).toBe(failure);
  });
});

describe("ManufacturerService", () => {
  const maker = { slug: "maker", name: "Maker", vehicleCount: 3 };
  const repository = {
    list: vi.fn<ManufacturerRepository["list"]>(async () => ({ items: [maker], nextCursor: "maker" })),
    findBySlug: vi.fn<ManufacturerRepository["findBySlug"]>(async (slug) => (slug === "maker" ? maker : null)),
  };
  const service = new ManufacturerService(repository);

  it("lists a page keeping the cursor", async () => {
    expect(await service.list({ limit: 1, cursor: "a" })).toEqual({ items: [maker], nextCursor: "maker" });
    expect(repository.list).toHaveBeenCalledExactlyOnceWith({ limit: 1, cursor: "a" });
  });

  it("returns one manufacturer or throws NotFoundError", async () => {
    expect(await service.get("maker")).toEqual(maker);
    await expectNotFound(service.get("nope"), "nope");
  });
});

describe("ComponentService", () => {
  it("lists summaries only, passing the filters on", async () => {
    const repository = fakeComponents({
      listByVehicle: vi.fn(async () => ({ items: [COMPONENT], nextCursor: null })),
    });
    const query = { limit: 5, system: "engine" };
    expect(await new ComponentService(repository).listByVehicle("car-a", query)).toEqual({
      items: [{ id: "rod", system: "engine", name: { en: "Rod" }, status: "unverified" }],
      nextCursor: null,
    });
    expect(repository.listByVehicle).toHaveBeenCalledExactlyOnceWith("car-a", query);
  });

  it("tells an unknown vehicle from a vehicle without matching components", async () => {
    await expectNotFound(new ComponentService(fakeComponents()).listByVehicle("nope", { limit: 5 }), "nope");
    const empty = fakeComponents({ listByVehicle: vi.fn(async () => ({ items: [], nextCursor: null })) });
    expect((await new ComponentService(empty).listByVehicle("car-a", { limit: 5 })).items).toEqual([]);
  });

  it("returns one component or throws NotFoundError naming both ids", async () => {
    const found = fakeComponents({ findById: vi.fn(async () => COMPONENT) });
    expect(await new ComponentService(found).get("car-a", "rod")).toEqual(COMPONENT);
    expect(found.findById).toHaveBeenCalledExactlyOnceWith("car-a", "rod");
    await expectNotFound(new ComponentService(fakeComponents()).get("car-a", "nope"), "car-a", "nope");
  });

  describe("getFromCatalog", () => {
    it("finds the only vehicle that has the component", async () => {
      const repository = fakeComponents({
        findVehicleSlugs: vi.fn(async () => ["car-a"]),
        findById: vi.fn(async () => COMPONENT),
      });
      expect(await new ComponentService(repository).getFromCatalog("rod")).toEqual({ vehicle: "car-a", ...COMPONENT });
      expect(repository.findById).toHaveBeenCalledExactlyOnceWith("car-a", "rod");
    });

    it("refuses an ambiguous id instead of choosing a vehicle", async () => {
      const repository = fakeComponents({ findVehicleSlugs: vi.fn(async () => ["car-a", "car-b"]) });
      const error = await rejection(new ComponentService(repository).getFromCatalog("rod"));
      expect(error).toBeInstanceOf(ConflictError);
      expect((error as ConflictError).status).toBe(409);
      expect(repository.findById).not.toHaveBeenCalled();
    });

    it("uses the given vehicle without searching the catalog", async () => {
      const repository = fakeComponents({ findById: vi.fn(async () => COMPONENT) });
      const dto = await new ComponentService(repository).getFromCatalog("rod", "car-b");
      expect(dto.vehicle).toBe("car-b");
      expect(repository.findVehicleSlugs).not.toHaveBeenCalled();
    });

    it("throws NotFoundError for an unknown component, with or without a vehicle", async () => {
      const service = new ComponentService(fakeComponents());
      await expectNotFound(service.getFromCatalog("nope"), "nope");
      await expectNotFound(service.getFromCatalog("nope", "car-a"), "nope", "car-a");
    });
  });
});

describe("ReferenceService", () => {
  it("lists the references of a vehicle, which may have none", async () => {
    expect(await new ReferenceService(fakeReferences([REFERENCE])).listByVehicle("car-a")).toEqual({
      items: [REFERENCE],
    });
    expect(await new ReferenceService(fakeReferences([])).listByVehicle("car-a")).toEqual({ items: [] });
  });

  it("throws NotFoundError for an unknown vehicle", async () => {
    await expectNotFound(new ReferenceService(fakeReferences(null)).listByVehicle("nope"), "nope");
  });
});
