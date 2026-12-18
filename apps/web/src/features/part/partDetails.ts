/**
 * Pure view model of the contextual part panel (F4). No React, no Three.js.
 *
 * Rules (project premises, same as the technical sheet):
 * - Texts come exactly from the IVF package, localized; nothing is invented.
 * - Nothing is shown as verified without a cited source: a "verified" item whose
 *   source does not resolve to a declared reference is downgraded to "unverified".
 * - References keep the numbering of the vehicle reference list ([1], [2], …), so the
 *   same number means the same source in the panel and on the technical sheet.
 * - A relation is a "link" (selects the related part) only when the target is a
 *   declared, selectable component; otherwise it is plain text.
 */
import type {
  IvfComponent,
  IvfReference,
  IvfRelationType,
  IvfStatus,
  IvfSystem,
} from "../../../../../packages/ivf/src/index.js";
import { localizeText } from "../explorer/localize";
import { type NumberedReference, numberReferences } from "../vehicle/technicalSheet";

export interface PartRelation {
  type: IvfRelationType;
  targetId: string;
  /** Localized name of the target (its id when the package gives none). */
  targetName: string;
  /** True when the target can be selected (rendered as a link). */
  selectable: boolean;
  description: string;
  status: IvfStatus;
  reference?: NumberedReference;
}

export interface PartSymptom {
  description: string;
  status: IvfStatus;
  reference?: NumberedReference;
}

export interface PartDetails {
  id: string;
  name: string;
  systemName: string;
  function: string;
  description: string;
  /** Status of name/function/description after the "no verified without source" rule. */
  status: IvfStatus;
  /** Resolved sources of the component texts, in the order the package lists them. */
  references: NumberedReference[];
  relations: PartRelation[];
  symptoms: PartSymptom[];
  /** Every reference cited anywhere in the panel, sorted by number, without duplicates. */
  citedReferences: NumberedReference[];
}

export interface PartSource {
  systems: ReadonlyArray<IvfSystem>;
  components: ReadonlyArray<IvfComponent>;
  references: ReadonlyArray<IvfReference>;
}

/** Effective status: verified only when declared verified AND backed by a resolved source. */
export function effectiveStatus(declared: IvfStatus | undefined, hasSource: boolean): IvfStatus {
  return declared === "verified" && hasSource ? "verified" : "unverified";
}

/**
 * Builds the panel content of `componentId`, or null when the id is not a declared
 * component. `selectableIds` lists the components that may be selected from a relation.
 */
export function buildPartDetails(
  source: PartSource,
  componentId: string | null | undefined,
  language: string | undefined,
  selectableIds: Iterable<string> = source.components.map((c) => c.id),
): PartDetails | null {
  if (typeof componentId !== "string" || componentId.length === 0) return null;
  const component = source.components.find((c) => c.id === componentId);
  if (!component) return null;

  const numbered = numberReferences([...source.references]);
  const refById = new Map(numbered.map((r) => [r.id, r]));
  const components = new Map(source.components.map((c) => [c.id, c]));
  const selectable = new Set(selectableIds);
  const system = source.systems.find((s) => s.id === component.system);
  const cited = new Map<string, NumberedReference>();
  const resolve = (id: string | undefined): NumberedReference | undefined => {
    const ref = id ? refById.get(id) : undefined;
    if (ref) cited.set(ref.id, ref);
    return ref;
  };

  const references = [...new Set(component.sourceRefs ?? [])]
    .map((id) => resolve(id))
    .filter((r): r is NumberedReference => r !== undefined);

  const relations: PartRelation[] = (component.relations ?? []).map((relation) => {
    const target = components.get(relation.target);
    const reference = resolve(relation.sourceRef);
    return {
      type: relation.type,
      targetId: relation.target,
      targetName: (target && localizeText(target.name, language)) || relation.target,
      selectable: target !== undefined && target.id !== component.id && selectable.has(target.id),
      description: localizeText(relation.description, language),
      status: effectiveStatus(relation.status, reference !== undefined),
      ...(reference ? { reference } : {}),
    };
  });

  const symptoms: PartSymptom[] = (component.failureSymptoms ?? []).map((symptom) => {
    const reference = resolve(symptom.sourceRef);
    return {
      description: localizeText(symptom.description, language),
      status: effectiveStatus(symptom.status, reference !== undefined),
      ...(reference ? { reference } : {}),
    };
  });

  return {
    id: component.id,
    name: localizeText(component.name, language) || component.id,
    systemName: (system && localizeText(system.name, language)) || component.system,
    function: localizeText(component.function, language),
    description: localizeText(component.description, language),
    status: effectiveStatus(component.status, references.length > 0),
    references,
    relations,
    symptoms,
    citedReferences: [...cited.values()].sort((a, b) => a.number - b.number),
  };
}
