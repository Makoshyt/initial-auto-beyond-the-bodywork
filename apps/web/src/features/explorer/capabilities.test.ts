import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  CAPABILITY_KEYS,
  emptyCapabilities,
  getCapabilities,
  hasCapability,
  type CapabilitySource,
} from "./capabilities";

const here = dirname(fileURLToPath(import.meta.url));
const examplePath = join(here, "../../../../../packages/ivf-examples/ae86-demo/vehicle.ivf.json");
const ae86 = JSON.parse(readFileSync(examplePath, "utf8")) as CapabilitySource;

const hinge = { pivot: [0, 1, 0], axis: "x", angleDeg: -50 };

function manifest(partial: Partial<CapabilitySource>): CapabilitySource {
  return { systems: [], components: [], animations: [], ...partial };
}

describe("getCapabilities — ae86-demo example package", () => {
  const caps = getCapabilities(ae86);

  it("supports exterior, engine and exploded modes in toolbar order", () => {
    expect(caps.modes).toEqual(["exterior", "engine", "exploded"]);
  });

  it("does not offer transmission, suspension or brakes (no such components declared)", () => {
    expect(caps.supports.transmission).toBe(false);
    expect(caps.supports.suspension).toBe(false);
    expect(caps.supports.brakes).toBe(false);
  });

  it("detects hood, doors, body hiding and the four-stroke animation", () => {
    expect(caps.supports.openHood).toBe(true);
    expect(caps.supports.openDoors).toBe(true);
    expect(caps.supports.hideBody).toBe(true);
    expect(caps.supports.animations).toBe(true);
    expect(caps.hoodIds).toEqual(["hood"]);
    expect(caps.doorIds).toEqual(["door-left", "door-right"]);
    expect(caps.openableIds).toEqual(["hood", "door-left", "door-right"]);
    expect(caps.bodyIds).toEqual(["body-shell", "hood", "door-left", "door-right"]);
    expect(caps.animations.map((a) => [a.id, a.type])).toEqual([["four-stroke-cycle", "four-stroke-cycle"]]);
  });

  it("lists explodable, selectable and isolatable components from the package", () => {
    expect(caps.explodableIds).not.toContain("body-shell");
    expect(caps.explodableIds).not.toContain("engine-block");
    expect(caps.explodableIds).toContain("cylinder-head");
    expect(caps.selectableIds).toContain("crankshaft");
    expect(caps.isolatableIds).toContain("piston-1");
    expect(caps.isolatableIds).not.toContain("body-shell");
  });

  it("exposes every capability key as a boolean", () => {
    expect(Object.keys(caps.supports).sort()).toEqual([...CAPABILITY_KEYS].sort());
    for (const key of CAPABILITY_KEYS) expect(typeof caps.supports[key]).toBe("boolean");
  });
});

describe("getCapabilities — modes come from declared systems", () => {
  it("shows transmission/suspension/brakes only when components of those systems exist", () => {
    const caps = getCapabilities(
      manifest({
        systems: [
          { id: "gearbox", kind: "transmission" },
          { id: "front-susp", kind: "suspension" },
          { id: "stopping", kind: "brakes" },
        ],
        components: [
          { id: "gear-set", system: "gearbox" },
          { id: "strut", system: "front-susp" },
        ],
      }),
    );
    expect(caps.modes).toEqual(["transmission", "suspension"]);
    expect(caps.supports.brakes).toBe(false);
    expect(caps.supports.exterior).toBe(false);
    expect(caps.supports.engine).toBe(false);
  });

  it("ignores components whose system is not declared", () => {
    const caps = getCapabilities(
      manifest({ components: [{ id: "ghost", system: "engine", explodeOffset: [0, 1, 0] }] }),
    );
    expect(caps.modes).toEqual([]);
    expect(caps.explodableIds).toEqual([]);
  });

  it("exploded mode requires at least one non-zero, finite explode offset", () => {
    const systems = [{ id: "engine", kind: "engine" }];
    const zero = getCapabilities(
      manifest({ systems, components: [{ id: "block", system: "engine", explodeOffset: [0, 0, 0] }] }),
    );
    expect(zero.supports.exploded).toBe(false);
    const bad = getCapabilities(
      manifest({ systems, components: [{ id: "block", system: "engine", explodeOffset: [Number.NaN, 1, 0] }] }),
    );
    expect(bad.supports.exploded).toBe(false);
    const ok = getCapabilities(
      manifest({ systems, components: [{ id: "block", system: "engine", explodeOffset: [0, 0.5, 0] }] }),
    );
    expect(ok.modes).toEqual(["engine", "exploded"]);
  });
});

describe("getCapabilities — actions come from interactions", () => {
  const systems = [{ id: "body", kind: "body" }];

  it("needs an `open` interaction with a valid hinge to open hood or doors", () => {
    const caps = getCapabilities(
      manifest({
        systems,
        components: [
          { id: "hood", system: "body", interactions: [{ type: "open" }] },
          { id: "door-left", system: "body", interactions: [{ type: "open", hinge: { ...hinge, angleDeg: 0 } }] },
          { id: "door-right", system: "body", interactions: [{ type: "select" }] },
        ],
      }),
    );
    expect(caps.supports.openHood).toBe(false);
    expect(caps.supports.openDoors).toBe(false);
    expect(caps.openableIds).toEqual([]);
  });

  it("recognises hood/bonnet and door ids by token, keeping other openings generic", () => {
    const open = [{ type: "open", hinge }];
    const caps = getCapabilities(
      manifest({
        systems,
        components: [
          { id: "bonnet", system: "body", interactions: open },
          { id: "rear-door", system: "body", interactions: open },
          { id: "trunk-lid", system: "body", interactions: open },
          { id: "doorstop", system: "body", interactions: open },
        ],
      }),
    );
    expect(caps.hoodIds).toEqual(["bonnet"]);
    expect(caps.doorIds).toEqual(["rear-door"]);
    expect(caps.openableIds).toEqual(["bonnet", "rear-door", "trunk-lid", "doorstop"]);
  });

  it("hideBody requires a body-system component with a `hide` interaction", () => {
    const noHide = getCapabilities(
      manifest({ systems, components: [{ id: "shell", system: "body", interactions: [{ type: "select" }] }] }),
    );
    expect(noHide.supports.hideBody).toBe(false);
    expect(noHide.supports.exterior).toBe(true);

    const engineHide = getCapabilities(
      manifest({
        systems: [{ id: "engine", kind: "engine" }],
        components: [{ id: "cover", system: "engine", interactions: [{ type: "hide" }] }],
      }),
    );
    expect(engineHide.supports.hideBody).toBe(false);
  });
});

describe("getCapabilities — animations", () => {
  const systems = [{ id: "engine", kind: "engine" }];
  const components = [
    { id: "piston-1", system: "engine" },
    { id: "crankshaft", system: "engine" },
  ];

  it("keeps animations with a known type whose targets all exist", () => {
    const caps = getCapabilities(
      manifest({
        systems,
        components,
        animations: [
          { id: "cycle", type: "four-stroke-cycle", targets: ["piston-1", "crankshaft", "piston-1"] },
          { id: "unknown-type", type: "custom-script", targets: ["piston-1"] },
          { id: "missing-target", type: "crank-rotation", targets: ["crankshaft", "piston-9"] },
          { id: "no-targets", type: "crank-rotation", targets: [] },
          { id: "cycle", type: "crank-rotation", targets: ["crankshaft"] },
        ],
      }),
    );
    expect(caps.animations).toEqual([{ id: "cycle", type: "four-stroke-cycle", targets: ["piston-1", "crankshaft"] }]);
    expect(caps.supports.animations).toBe(true);
  });

  it("reports no animations when none are declared", () => {
    expect(getCapabilities(manifest({ systems, components })).supports.animations).toBe(false);
  });
});

describe("getCapabilities — robustness", () => {
  it("returns empty capabilities for null, undefined or malformed input", () => {
    for (const input of [null, undefined, 42, "x", {}, { systems: "nope", components: {} }]) {
      expect(getCapabilities(input as CapabilitySource)).toEqual(emptyCapabilities());
    }
  });

  it("skips duplicate and malformed component entries", () => {
    const caps = getCapabilities(
      manifest({
        systems: [{ id: "engine", kind: "engine" }],
        components: [
          null as never,
          { id: "", system: "engine" },
          { id: "block", system: "engine", interactions: [{ type: "select" }] },
          { id: "block", system: "engine", interactions: [{ type: "select" }] },
        ],
      }),
    );
    expect(caps.selectableIds).toEqual(["block"]);
  });

  it("does not mutate the manifest and returns independent results", () => {
    const input = manifest({
      systems: [{ id: "engine", kind: "engine" }],
      components: [{ id: "block", system: "engine", explodeOffset: [0, 1, 0] }],
    });
    const before = JSON.stringify(input);
    const a = getCapabilities(input);
    a.modes.push("brakes");
    a.supports.brakes = true;
    const b = getCapabilities(input);
    expect(JSON.stringify(input)).toBe(before);
    expect(b.modes).toEqual(["engine", "exploded"]);
    expect(b.supports.brakes).toBe(false);
  });

  it("hasCapability handles null capabilities", () => {
    expect(hasCapability(null, "engine")).toBe(false);
    expect(hasCapability(getCapabilities(ae86), "engine")).toBe(true);
    expect(hasCapability(getCapabilities(ae86), "brakes")).toBe(false);
  });
});
