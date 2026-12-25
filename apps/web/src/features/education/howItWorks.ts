/**
 * Pure view model of the "How it works" section. No React, no Three.js.
 *
 * - A topic appears only when the package declares what it explains.
 * - The function of each component is the text of the package; components with the same
 *   text, status and sources (e.g. the four pistons) share one entry.
 * - References keep the numbering of the technical sheet. Nothing is shown as verified
 *   without a source declared by the package.
 */
import type { IvfManifest, IvfStatus, IvfSystemKind } from "../../../../../packages/ivf/src/index.js";
import { localizeText } from "../explorer/localize";
import { effectiveStatus } from "../part/partDetails";
import { type NumberedReference, numberReferences } from "../vehicle/technicalSheet";
import { DOHC_16_VALVES_TOPIC, type EngineTopic, FOUR_STROKE_TOPIC, type StrokeId } from "./engineContent";

export interface HowItWorksTopic {
  id: EngineTopic["id"];
  title: string;
  paragraphs: string[];
  strokes: { id: StrokeId; text: string }[];
  status: IvfStatus;
  references: NumberedReference[];
}

export interface HowItWorksPart {
  /** Ids of the components that share this entry. */
  ids: string[];
  names: string[];
  function: string;
  status: IvfStatus;
  references: NumberedReference[];
}

export interface HowItWorks {
  topics: HowItWorksTopic[];
  parts: HowItWorksPart[];
  /** Every reference cited by the section, sorted by number, without duplicates. */
  citedReferences: NumberedReference[];
}

export type HowItWorksSource = Pick<IvfManifest, "specs" | "systems" | "components" | "animations" | "references">;

/** Systems whose components take part in the engine cycle. */
const ENGINE_KINDS: ReadonlySet<IvfSystemKind> = new Set<IvfSystemKind>(["engine", "exhaust"]);

function declaredTopics({ specs, animations }: HowItWorksSource): EngineTopic[] {
  const spec = (key: string) => specs.find((s) => s.key === key)?.value;
  const topics: EngineTopic[] = [];
  if (animations?.some((a) => a.type === "four-stroke-cycle")) topics.push(FOUR_STROKE_TOPIC);
  if (
    /\bDOHC\b/i.test(String(spec("engine.valvetrain") ?? "")) &&
    spec("engine.cylinders") === 4 &&
    spec("engine.valvesPerCylinder") === 4
  ) {
    topics.push(DOHC_16_VALVES_TOPIC);
  }
  return topics;
}

/** Returns null when the package declares nothing that this section explains. */
export function buildHowItWorks(source: HowItWorksSource, language: string | undefined): HowItWorks | null {
  const numbered = numberReferences(source.references);
  const cited = new Set<string>();
  const resolve = (ids: readonly string[] | undefined): NumberedReference[] => {
    const found = numbered.filter((reference) => ids?.includes(reference.id));
    for (const reference of found) cited.add(reference.id);
    return found;
  };

  const topics = declaredTopics(source).map((topic): HowItWorksTopic => {
    const references = resolve(topic.sourceRefs);
    return {
      id: topic.id,
      title: localizeText(topic.title, language),
      paragraphs: topic.paragraphs.map((text) => localizeText(text, language)),
      strokes: (topic.strokes ?? []).map((stroke) => ({ id: stroke.id, text: localizeText(stroke.text, language) })),
      status: effectiveStatus(topic.status, references.length > 0),
      references,
    };
  });

  const engineSystems = new Set(source.systems.filter((s) => ENGINE_KINDS.has(s.kind)).map((s) => s.id));
  const parts = new Map<string, HowItWorksPart>();
  for (const component of source.components) {
    if (!engineSystems.has(component.system)) continue;
    const references = resolve(component.sourceRefs);
    const status = effectiveStatus(component.status, references.length > 0);
    const text = localizeText(component.function, language);
    const name = localizeText(component.name, language) || component.id;
    const key = JSON.stringify([text, status, references.map((r) => r.id)]);
    const same = parts.get(key);
    if (same) {
      same.ids.push(component.id);
      same.names.push(name);
    } else {
      parts.set(key, { ids: [component.id], names: [name], function: text, status, references });
    }
  }

  if (topics.length === 0 && parts.size === 0) return null;
  return { topics, parts: [...parts.values()], citedReferences: numbered.filter((r) => cited.has(r.id)) };
}
