import { describe, expect, it } from "vitest";
import manifest from "../../../../../packages/ivf-examples/ae86-demo/vehicle.ivf.json";
import { getCapabilities } from "./capabilities";
import { loadVehiclePackage, STATIC_PACKAGES } from "./vehiclePackages";

const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

describe("loadVehiclePackage", () => {
  it("loads, validates and derives the capabilities of the bundled example", () => {
    const result = loadVehiclePackage("ae86-demo");
    expect(result.status).toBe("ok");
    if (result.status !== "ok") return;
    expect(result.manifest.id).toBe("ae86-demo");
    expect(result.assetPath).toBe("procedural:ae86-demo");
    expect(result.demonstration).toBe(true);
    expect(result.capabilities).toEqual(getCapabilities(result.manifest));
    expect(result.capabilities.modes).toContain("exterior");
  });

  it("bundles only declared packages", () => {
    expect(Object.keys(STATIC_PACKAGES)).toEqual(["ae86-demo"]);
  });

  it.each([undefined, "", "rx7-fd", "AE86", "../ae86-demo", "constructor", "__proto__", "hasOwnProperty"])(
    "reports %s as not found",
    (id) => {
      expect(loadVehiclePackage(id).status).toBe("not-found");
    },
  );

  it("rejects a manifest that fails the JSON Schema", () => {
    const result = loadVehiclePackage("broken", { broken: { ivfVersion: "0.1", id: "broken" } });
    expect(result.status).toBe("invalid");
    if (result.status !== "invalid") return;
    expect(result.errors.length).toBeGreaterThan(0);
    expect(result.errors.every((e) => e.kind === "schema")).toBe(true);
  });

  it("rejects a package that references an external URL", () => {
    const hostile = clone(manifest) as { id: string; assets: Array<{ path: string }> };
    hostile.id = "hostile";
    hostile.assets[0]!.path = "https://example.invalid/model.glb";
    const result = loadVehiclePackage("hostile", { hostile });
    expect(result.status).toBe("invalid");
  });

  it("rejects a package that escapes its directory", () => {
    const hostile = clone(manifest) as { id: string; assets: Array<{ path: string }> };
    hostile.id = "escape";
    hostile.assets[0]!.path = "../../secret.glb";
    expect(loadVehiclePackage("escape", { escape: hostile }).status).toBe("invalid");
  });

  it("rejects a manifest whose id does not match the requested vehicle", () => {
    const result = loadVehiclePackage("other-car", { "other-car": clone(manifest) });
    expect(result.status).toBe("invalid");
    if (result.status !== "invalid") return;
    expect(result.errors[0]).toMatchObject({ path: "/id", kind: "semantic" });
  });

  it("rejects a non-object registry entry without throwing", () => {
    expect(loadVehiclePackage("nothing", { nothing: null }).status).toBe("invalid");
    expect(loadVehiclePackage("text", { text: "not a manifest" }).status).toBe("invalid");
  });
});
