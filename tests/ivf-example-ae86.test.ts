import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { validateManifestText, type IvfManifest } from "../packages/ivf/src/index.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const PACKAGE_DIR = join(ROOT, "packages/ivf-examples/ae86-demo");
const MANIFEST_TEXT = readFileSync(join(PACKAGE_DIR, "vehicle.ivf.json"), "utf8");
const manifest = JSON.parse(MANIFEST_TEXT) as IvfManifest;

const LOCALE = /^[a-z]{2}(?:-[A-Z]{2})?$/;

/** Collects every localized text object (keys are locale codes, including "en"). */
function localizedObjects(value: unknown, path = "", found: { path: string; obj: Record<string, unknown> }[] = []) {
  if (Array.isArray(value)) {
    value.forEach((item, i) => localizedObjects(item, `${path}/${i}`, found));
  } else if (value !== null && typeof value === "object") {
    const obj = value as Record<string, unknown>;
    const keys = Object.keys(obj);
    if (keys.includes("en") && keys.every((k) => LOCALE.test(k))) {
      found.push({ path, obj });
    } else {
      for (const [k, v] of Object.entries(obj)) localizedObjects(v, `${path}/${k}`, found);
    }
  }
  return found;
}

/** Collects every "status" value in the manifest. */
function statuses(value: unknown, found: string[] = []): string[] {
  if (Array.isArray(value)) value.forEach((v) => statuses(v, found));
  else if (value !== null && typeof value === "object") {
    for (const [k, v] of Object.entries(value)) {
      if (k === "status" && typeof v === "string") found.push(v);
      else statuses(v, found);
    }
  }
  return found;
}

describe("ae86-demo example package", () => {
  it("is valid against the IVF 0.1 schema and semantic checks", () => {
    const result = validateManifestText(MANIFEST_TEXT);
    expect(result.errors).toEqual([]);
    expect(result.valid).toBe(true);
  });

  it("identifies the vehicle and the package as a demonstration", () => {
    expect(manifest.id).toBe("ae86-demo");
    expect(manifest.vehicle.manufacturer).toBe("Toyota");
    expect(manifest.vehicle.generation).toBe("AE86");
    expect(manifest.name?.en).toMatch(/demonstration/i);
    expect(manifest.name?.["pt-BR"]).toMatch(/demonstração/i);
  });

  it("uses only the procedural demonstration asset", () => {
    expect(manifest.assets).toHaveLength(1);
    const [asset] = manifest.assets;
    expect(asset?.path).toBe("procedural:ae86-demo");
    expect(asset?.demonstration).toBe(true);
    expect(asset?.description?.en).toMatch(/not an exact replica/i);
  });

  it("declares the required demonstration components", () => {
    const ids = manifest.components.map((c) => c.id);
    for (const id of [
      "body-shell",
      "hood",
      "door-left",
      "door-right",
      "engine-block",
      "cylinder-head",
      "valve-cover",
      "crankshaft",
      "camshaft-intake",
      "camshaft-exhaust",
      "intake-manifold",
      "exhaust-manifold",
    ]) {
      expect(ids, id).toContain(id);
    }
    expect(ids.filter((id) => /^piston-\d$/.test(id))).toHaveLength(4);
    expect(ids.filter((id) => /^rod-\d$/.test(id))).toHaveLength(4);
    expect(ids.filter((id) => id.startsWith("wheel-"))).toHaveLength(4);
  });

  it("lets the hood and both doors open with a hinge", () => {
    for (const id of ["hood", "door-left", "door-right"]) {
      const component = manifest.components.find((c) => c.id === id);
      expect(component?.interactions?.some((i) => i.type === "open" && i.hinge), id).toBe(true);
    }
  });

  it("keeps every spec unverified with a sourceRef to a declared reference", () => {
    const refs = new Set(manifest.references.map((r) => r.id));
    expect(manifest.specs.length).toBeGreaterThan(0);
    for (const spec of manifest.specs) {
      expect(spec.status, spec.key).toBe("unverified");
      expect(spec.sourceRef, spec.key).toBeDefined();
      expect(refs.has(spec.sourceRef!), spec.key).toBe(true);
    }
  });

  it("marks nothing as verified", () => {
    const all = statuses(manifest);
    expect(all.length).toBeGreaterThan(0);
    expect(new Set(all)).toEqual(new Set(["unverified"]));
  });

  it("flags references as pending human confirmation", () => {
    for (const ref of manifest.references) {
      expect(`${ref.title} ${ref.locator ?? ""}`, ref.id).toMatch(/to be confirmed/i);
    }
  });

  it("localizes every text in en and pt-BR", () => {
    const texts = localizedObjects(manifest);
    expect(texts.length).toBeGreaterThan(50);
    for (const { path, obj } of texts) {
      expect(typeof obj["en"], path).toBe("string");
      expect(typeof obj["pt-BR"], path).toBe("string");
    }
  });

  it("declares an educational four-stroke animation over existing engine parts", () => {
    const animation = manifest.animations?.find((a) => a.type === "four-stroke-cycle");
    expect(animation?.params?.cylinders).toBe(4);
    expect(animation?.label.en).toMatch(/educational/i);
    expect(animation?.targets).toEqual(expect.arrayContaining(["piston-1", "rod-1", "crankshaft"]));
  });

  it("ships a README that states the demonstration status", () => {
    const readmePath = join(PACKAGE_DIR, "README.md");
    expect(existsSync(readmePath)).toBe(true);
    const readme = readFileSync(readmePath, "utf8");
    expect(readme).toMatch(/Demonstration geometry — not an exact replica/);
    expect(readme).toMatch(/unverified/);
  });
});
