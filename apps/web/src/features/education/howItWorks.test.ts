/** View model of "How it works": topics, component functions, sources and status. */
import { describe, expect, it } from "vitest";
import manifestJson from "../../../../../packages/ivf-examples/ae86-demo/vehicle.ivf.json";
import type { IvfManifest } from "../../../../../packages/ivf/src/index.js";
import { DOHC_16_VALVES_TOPIC, FOUR_STROKE_TOPIC } from "./engineContent";
import { buildHowItWorks } from "./howItWorks";

const manifest = manifestJson as unknown as IvfManifest;
const clone = (): IvfManifest => JSON.parse(JSON.stringify(manifest)) as IvfManifest;
const TOPICS = [FOUR_STROKE_TOPIC, DOHC_16_VALVES_TOPIC];

describe("engine content", () => {
  it("is written in both languages, unverified, and cites references of the example manifest", () => {
    const declared = manifest.references.map((r) => r.id);
    for (const topic of TOPICS) {
      expect(topic.status, topic.id).toBe("unverified");
      expect(topic.sourceRefs.length, topic.id).toBeGreaterThan(0);
      for (const ref of topic.sourceRefs) expect(declared, topic.id).toContain(ref);
      for (const text of [topic.title, ...topic.paragraphs, ...(topic.strokes ?? []).map((s) => s.text)]) {
        expect(text.en.trim()).not.toBe("");
        expect(text["pt-BR"].trim()).not.toBe("");
        expect(text["pt-BR"]).not.toBe(text.en);
      }
    }
  });

  it("describes the four strokes in the order of the cycle", () => {
    expect(FOUR_STROKE_TOPIC.strokes?.map((s) => s.id)).toEqual(["intake", "compression", "power", "exhaust"]);
  });
});

describe("buildHowItWorks", () => {
  it("explains the cycle, the valvetrain and every engine component of the example", () => {
    const content = buildHowItWorks(manifest, "en")!;
    expect(content.topics.map((t) => t.id)).toEqual(["four-stroke-cycle", "dohc-16-valves"]);

    const expected = manifest.components.filter((c) => c.system === "engine" || c.system === "exhaust").map((c) => c.id);
    expect(content.parts.flatMap((p) => p.ids).sort()).toEqual([...expected].sort());
    for (const part of content.parts) {
      for (const id of part.ids) {
        expect(part.function).toBe(manifest.components.find((c) => c.id === id)!.function.en);
      }
    }
  });

  it("groups components that share text, status and sources", () => {
    const pistons = buildHowItWorks(manifest, "pt-BR")!.parts.find((p) => p.ids.includes("piston-1"))!;
    expect(pistons.names).toEqual(["Pistão 1", "Pistão 2", "Pistão 3", "Pistão 4"]);
    expect(pistons.function).toBe("Transmite a pressão da combustão para a biela.");

    const changed = clone();
    changed.components.find((c) => c.id === "piston-2")!.status = "verified";
    const parts = buildHowItWorks(changed, "en")!.parts;
    expect(parts.find((p) => p.ids.includes("piston-1"))).toMatchObject({
      ids: ["piston-1", "piston-3", "piston-4"],
      status: "unverified",
    });
    expect(parts.find((p) => p.ids.includes("piston-2"))).toMatchObject({ ids: ["piston-2"], status: "verified" });
  });

  it("numbers the sources as in the technical sheet and lists only the cited ones", () => {
    const content = buildHowItWorks(manifest, "en")!;
    expect(content.topics[0]!.references.map((r) => r.number)).toEqual([3]);
    expect(content.topics[1]!.references.map((r) => r.number)).toEqual([1, 3]);
    expect(content.citedReferences.map((r) => r.id)).toEqual(["toyota-4age-repair-manual", "heywood-ice-fundamentals"]);
  });

  it("never shows a component as verified when its source is not declared", () => {
    const m = clone();
    m.references = [];
    for (const component of m.components) component.status = "verified";
    const content = buildHowItWorks(m, "en")!;
    for (const item of [...content.topics, ...content.parts]) {
      expect(item).toMatchObject({ status: "unverified", references: [] });
    }
    expect(content.citedReferences).toEqual([]);
  });

  it("shows a topic only when the package declares what it explains", () => {
    const m = clone();
    delete m.animations;
    expect(buildHowItWorks(m, "en")!.topics.map((t) => t.id)).toEqual(["dohc-16-valves"]);

    m.specs = m.specs.map((s) => (s.key === "engine.valvesPerCylinder" ? { ...s, value: 2 } : s));
    expect(buildHowItWorks(m, "en")!.topics).toEqual([]);

    m.components = m.components.filter((c) => c.system === "body");
    expect(buildHowItWorks(m, "en")).toBeNull();
  });
});
