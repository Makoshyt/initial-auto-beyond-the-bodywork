/**
 * Public contract (DTOs + JSON Schemas) of the vehicles domain.
 *
 * Every spec keeps its unit, source and verification status: the API never turns an
 * unverified value into a verified one, and never fills a missing spec.
 */
import type { IvfLocalizedText, IvfStatus } from "../../../../../packages/ivf/src/index.js";
import {
  localizedTextSchema,
  nullableInteger,
  nullableLocalizedTextSchema,
  nullableString,
  pageSchema,
  paginationQueryProperties,
  slugSchema,
  statusSchema,
} from "../../shared/schemas.js";
import { referenceSchema, toReferenceDto, type ReferenceDto } from "../references/dto.js";
import type { ReferenceRecord } from "../references/repository.js";
import type { SpecRecord, SystemRecord, VehicleDetailRecord, VehicleSummaryRecord } from "./repository.js";

/**
 * Garage columns (F7) and the spec keys accepted for each one, in order of preference.
 * Same convention as the frontend (apps/web/src/data/vehicleRepository.ts).
 */
export const KEY_SPEC_COLUMNS = Object.freeze({
  engine: ["engine.code"],
  power: ["engine.power", "performance.power"],
  torque: ["engine.torque", "performance.torque"],
  weight: ["mass.curb", "weight.curb", "body.curbWeight"],
  drivetrain: ["drivetrain.layout"],
} as const);

export type KeySpecColumn = keyof typeof KEY_SPEC_COLUMNS;

export const KEY_SPEC_KEYS: readonly string[] = Object.values(KEY_SPEC_COLUMNS).flat();

export interface SpecDto {
  key: string;
  label: IvfLocalizedText | null;
  value: number | string;
  unit: string;
  /** Id of an item of the vehicle `references`, or null when unsourced. */
  sourceRef: string | null;
  status: IvfStatus;
}

export interface VehicleSummaryDto {
  slug: string;
  name: IvfLocalizedText | null;
  manufacturer: { slug: string; name: string };
  model: string;
  generation: string;
  version: string;
  years: { start: number; end: number | null };
  demonstration: boolean;
  keySpecs: Partial<Record<KeySpecColumn, SpecDto>>;
}

export interface SystemDto {
  id: string;
  kind: string;
  name: IvfLocalizedText;
  description: IvfLocalizedText | null;
  componentCount: number;
}

export interface VehicleDetailDto extends VehicleSummaryDto {
  history: IvfLocalizedText | null;
  specs: SpecDto[];
  systems: SystemDto[];
  references: ReferenceDto[];
}

export interface ListVehiclesQuery {
  limit: number;
  cursor?: string;
  manufacturer?: string;
}

export function toSpecDto(record: SpecRecord): SpecDto {
  return {
    key: record.key,
    label: record.label,
    value: record.value,
    unit: record.unit,
    sourceRef: record.sourceRef,
    status: record.status,
  };
}

/** Picks the garage specs: for each column, the first accepted key that is declared. */
export function pickKeySpecs(specs: readonly SpecRecord[]): Partial<Record<KeySpecColumn, SpecDto>> {
  const picked: Partial<Record<KeySpecColumn, SpecDto>> = {};
  for (const column of Object.keys(KEY_SPEC_COLUMNS) as KeySpecColumn[]) {
    for (const key of KEY_SPEC_COLUMNS[column]) {
      const spec = specs.find((s) => s.key === key);
      if (spec) {
        picked[column] = toSpecDto(spec);
        break;
      }
    }
  }
  return picked;
}

export function toVehicleSummaryDto(record: VehicleSummaryRecord, specs: readonly SpecRecord[]): VehicleSummaryDto {
  return {
    slug: record.slug,
    name: record.name,
    manufacturer: { slug: record.manufacturer.slug, name: record.manufacturer.name },
    model: record.model,
    generation: record.generation,
    version: record.version,
    years: { start: record.yearStart, end: record.yearEnd },
    demonstration: record.demonstration,
    keySpecs: pickKeySpecs(specs),
  };
}

function toSystemDto(record: SystemRecord): SystemDto {
  return {
    id: record.id,
    kind: record.kind,
    name: record.name,
    description: record.description,
    componentCount: record.componentCount,
  };
}

export function toVehicleDetailDto(
  record: VehicleDetailRecord,
  references: readonly ReferenceRecord[],
): VehicleDetailDto {
  return {
    ...toVehicleSummaryDto(record, record.specs),
    history: record.history,
    specs: record.specs.map(toSpecDto),
    systems: record.systems.map(toSystemDto),
    references: references.map(toReferenceDto),
  };
}

// ---------------------------------------------------------------------------
// JSON Schemas
// ---------------------------------------------------------------------------

export const specSchema = {
  type: "object",
  required: ["key", "label", "value", "unit", "sourceRef", "status"],
  properties: {
    key: { type: "string" },
    label: nullableLocalizedTextSchema,
    value: { type: ["number", "string"] },
    unit: { type: "string" },
    sourceRef: nullableString,
    status: statusSchema,
  },
} as const;

const vehicleSummaryProperties = {
  slug: slugSchema,
  name: nullableLocalizedTextSchema,
  manufacturer: {
    type: "object",
    required: ["slug", "name"],
    properties: { slug: slugSchema, name: { type: "string" } },
  },
  model: { type: "string" },
  generation: { type: "string" },
  version: { type: "string" },
  years: {
    type: "object",
    required: ["start", "end"],
    properties: { start: { type: "integer" }, end: nullableInteger },
  },
  demonstration: { type: "boolean" },
  keySpecs: {
    type: "object",
    properties: Object.fromEntries(Object.keys(KEY_SPEC_COLUMNS).map((column) => [column, specSchema])),
  },
} as const;

const vehicleSummaryRequired = [
  "slug",
  "name",
  "manufacturer",
  "model",
  "generation",
  "version",
  "years",
  "demonstration",
  "keySpecs",
];

export const vehicleSummarySchema = {
  type: "object",
  required: vehicleSummaryRequired,
  properties: vehicleSummaryProperties,
} as const;

export const systemSchema = {
  type: "object",
  required: ["id", "kind", "name", "description", "componentCount"],
  properties: {
    id: slugSchema,
    kind: { type: "string" },
    name: localizedTextSchema,
    description: nullableLocalizedTextSchema,
    componentCount: { type: "integer", minimum: 0 },
  },
} as const;

export const vehicleDetailSchema = {
  type: "object",
  required: [...vehicleSummaryRequired, "history", "specs", "systems", "references"],
  properties: {
    ...vehicleSummaryProperties,
    history: nullableLocalizedTextSchema,
    specs: { type: "array", items: specSchema },
    systems: { type: "array", items: systemSchema },
    references: { type: "array", items: referenceSchema },
  },
} as const;

const ivfObject = { type: "object", additionalProperties: true } as const;
const ivfList = { type: "array", items: ivfObject } as const;

/**
 * Envelope of an IVF manifest. The items are open on purpose: their contract is the IVF JSON
 * Schema, already enforced when the package was imported, and is not duplicated here.
 */
export const ivfManifestSchema = {
  type: "object",
  description: "IVF manifest; the full contract is packages/ivf/schema/ivf-0.1.schema.json",
  required: ["ivfVersion", "id", "vehicle", "specs", "systems", "components", "assets", "licenses", "references"],
  properties: {
    ivfVersion: { type: "string" },
    id: slugSchema,
    name: localizedTextSchema,
    history: localizedTextSchema,
    vehicle: ivfObject,
    specs: ivfList,
    systems: ivfList,
    components: ivfList,
    cameras: ivfList,
    animations: ivfList,
    assets: ivfList,
    licenses: ivfList,
    references: ivfList,
  },
} as const;

export const vehiclePageSchema = pageSchema(vehicleSummarySchema);

export const listVehiclesQuerySchema = {
  type: "object",
  properties: {
    ...paginationQueryProperties,
    manufacturer: { ...slugSchema, description: "Only vehicles of this manufacturer" },
  },
  additionalProperties: false,
} as const;
