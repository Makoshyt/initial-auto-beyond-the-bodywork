/**
 * Pure helpers of the vehicle page (F8): turn a validated IVF manifest into the view
 * model of the technical sheet. No React, no Three.js.
 *
 * Rules (project premises):
 * - Values are shown exactly as declared, with their unit; nothing is invented.
 * - References are numbered in manifest order ([1], [2], …) and each spec points to the
 *   number of its `sourceRef`; a spec without a resolvable source has no source.
 * - Nothing is shown as verified without a cited source: "verified" without a source is
 *   downgraded to "unverified" (same rule as SpecRow.effectiveStatus).
 * - IVF 0.1 has no source/status field for `history`, so the history is always shown as
 *   unverified and points to the reference list (decision D-pagina-veiculo in DECISOES.md).
 */
import type {
  IvfAsset,
  IvfLicense,
  IvfManifest,
  IvfReference,
  IvfStatus,
} from "../../../../../packages/ivf/src/index.js";
import { localizeText } from "../explorer/localize";

export interface NumberedReference {
  id: string;
  /** 1-based position in the reference list. */
  number: number;
  /** Anchor id of the list item (`ref-<id>`). */
  anchor: string;
  /** Full citation: author, title, publisher, year, locator. */
  citation: string;
  /** Short label used next to a spec: "[1] Title". */
  shortLabel: string;
  url?: string;
  accessed?: string;
}

export interface SheetSpec {
  key: string;
  label: string;
  value: string | number;
  unit: string;
  /** Status after applying the "no verified without source" rule. */
  status: IvfStatus;
  reference?: NumberedReference;
}

export interface SheetCredit {
  assetId: string;
  description: string;
  path: string;
  demonstration: boolean;
  license?: IvfLicense;
}

export interface TechnicalSheet {
  id: string;
  name: string;
  history: string;
  vehicle: IvfManifest["vehicle"];
  demonstration: boolean;
  specs: SheetSpec[];
  references: NumberedReference[];
  credits: SheetCredit[];
}

/** "John B. Heywood. Internal Combustion Engine Fundamentals. McGraw-Hill, 1988. Locator." */
export function formatCitation(reference: IvfReference): string {
  const publication = [reference.publisher, reference.year].filter((part) => part !== undefined && part !== "").join(", ");
  return [reference.author, reference.title, publication, reference.locator]
    .map((part) => (part === undefined ? "" : String(part).trim()))
    .filter((part) => part.length > 0)
    .map((part) => (/[.!?)]$/.test(part) ? part : `${part}.`))
    .join(" ");
}

export function numberReferences(references: readonly IvfReference[]): NumberedReference[] {
  return references.map((reference, index) => ({
    id: reference.id,
    number: index + 1,
    anchor: `ref-${reference.id}`,
    citation: formatCitation(reference),
    shortLabel: `[${index + 1}] ${reference.title}`,
    ...(reference.url ? { url: reference.url } : {}),
    ...(reference.accessed ? { accessed: reference.accessed } : {}),
  }));
}

/** Label of a spec: localized label, or its key when the package gives none. */
function specLabel(label: IvfManifest["specs"][number]["label"], key: string, language: string | undefined): string {
  return localizeText(label, language) || key;
}

function assetDescription(asset: IvfAsset, language: string | undefined): string {
  return localizeText(asset.description, language) || asset.id;
}

export function buildTechnicalSheet(manifest: IvfManifest, language: string | undefined): TechnicalSheet {
  const references = numberReferences(manifest.references);
  const byId = new Map(references.map((reference) => [reference.id, reference]));
  const licenses = new Map(manifest.licenses.map((license) => [license.id, license]));

  const specs: SheetSpec[] = manifest.specs.map((spec) => {
    const reference = spec.sourceRef ? byId.get(spec.sourceRef) : undefined;
    return {
      key: spec.key,
      label: specLabel(spec.label, spec.key, language),
      value: spec.value,
      unit: spec.unit.trim(),
      status: spec.status === "verified" && reference ? "verified" : "unverified",
      ...(reference ? { reference } : {}),
    };
  });

  const credits: SheetCredit[] = manifest.assets.map((asset) => {
    const license = licenses.get(asset.license);
    return {
      assetId: asset.id,
      description: assetDescription(asset, language),
      path: asset.path,
      demonstration: asset.demonstration === true,
      ...(license ? { license } : {}),
    };
  });

  return {
    id: manifest.id,
    name:
      localizeText(manifest.name, language) || `${manifest.vehicle.manufacturer} ${manifest.vehicle.model}`.trim(),
    history: localizeText(manifest.history, language),
    vehicle: manifest.vehicle,
    demonstration: credits.some((credit) => credit.demonstration),
    specs,
    references,
    credits,
  };
}
