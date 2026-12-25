/**
 * Public contract (DTOs + JSON Schemas) of the components domain (F4 content).
 * Relations and symptoms keep their source and status; missing statuses are "unverified".
 */
import type { IvfLocalizedText, IvfStatus } from "../../../../../packages/ivf/src/index.js";
import {
  localizedTextSchema,
  nullableLocalizedTextSchema,
  nullableString,
  pageSchema,
  paginationQueryProperties,
  slugSchema,
  statusSchema,
} from "../../shared/schemas.js";
import type { ComponentRecord, ComponentSummaryRecord } from "./repository.js";

export interface ComponentSummaryDto {
  id: string;
  system: string;
  name: IvfLocalizedText;
  status: IvfStatus;
}

export interface RelationDto {
  type: string;
  target: string;
  description: IvfLocalizedText | null;
  sourceRef: string | null;
  status: IvfStatus;
}

export interface FailureSymptomDto {
  description: IvfLocalizedText;
  sourceRef: string | null;
  status: IvfStatus;
}

export interface ComponentDto extends ComponentSummaryDto {
  function: IvfLocalizedText;
  description: IvfLocalizedText;
  nodeName: string;
  sourceRefs: string[];
  relations: RelationDto[];
  failureSymptoms: FailureSymptomDto[];
}

/** Component found without going through its vehicle: says which vehicle it belongs to. */
export interface CatalogComponentDto extends ComponentDto {
  vehicle: string;
}

export interface CatalogComponentQuery {
  vehicle?: string;
}

export interface ListComponentsQuery {
  limit: number;
  cursor?: string;
  system?: string;
}

export interface ComponentParams {
  slug: string;
  componentId: string;
}

export function toComponentSummaryDto(record: ComponentSummaryRecord): ComponentSummaryDto {
  return { id: record.id, system: record.system, name: record.name, status: record.status };
}

export function toComponentDto(record: ComponentRecord): ComponentDto {
  return {
    ...toComponentSummaryDto(record),
    function: record.function,
    description: record.description,
    nodeName: record.nodeName,
    sourceRefs: [...record.sourceRefs],
    relations: record.relations.map((r) => ({
      type: r.type,
      target: r.target,
      description: r.description,
      sourceRef: r.sourceRef,
      status: r.status,
    })),
    failureSymptoms: record.failureSymptoms.map((s) => ({
      description: s.description,
      sourceRef: s.sourceRef,
      status: s.status,
    })),
  };
}

// ---------------------------------------------------------------------------
// JSON Schemas
// ---------------------------------------------------------------------------

const summaryProperties = {
  id: slugSchema,
  system: slugSchema,
  name: localizedTextSchema,
  status: statusSchema,
} as const;

export const componentSummarySchema = {
  type: "object",
  required: ["id", "system", "name", "status"],
  properties: summaryProperties,
} as const;

export const relationSchema = {
  type: "object",
  required: ["type", "target", "description", "sourceRef", "status"],
  properties: {
    type: { type: "string" },
    target: slugSchema,
    description: nullableLocalizedTextSchema,
    sourceRef: nullableString,
    status: statusSchema,
  },
} as const;

export const failureSymptomSchema = {
  type: "object",
  required: ["description", "sourceRef", "status"],
  properties: {
    description: localizedTextSchema,
    sourceRef: nullableString,
    status: statusSchema,
  },
} as const;

export const componentSchema = {
  type: "object",
  required: [
    "id",
    "system",
    "name",
    "status",
    "function",
    "description",
    "nodeName",
    "sourceRefs",
    "relations",
    "failureSymptoms",
  ],
  properties: {
    ...summaryProperties,
    function: localizedTextSchema,
    description: localizedTextSchema,
    nodeName: { type: "string" },
    sourceRefs: { type: "array", items: { type: "string" } },
    relations: { type: "array", items: relationSchema },
    failureSymptoms: { type: "array", items: failureSymptomSchema },
  },
} as const;

export const catalogComponentSchema = {
  type: "object",
  required: ["vehicle", ...componentSchema.required],
  properties: { vehicle: slugSchema, ...componentSchema.properties },
} as const;

export const catalogComponentParamsSchema = {
  type: "object",
  required: ["id"],
  properties: { id: slugSchema },
  additionalProperties: false,
} as const;

export const catalogComponentQuerySchema = {
  type: "object",
  properties: { vehicle: { ...slugSchema, description: "Vehicle that has the component" } },
  additionalProperties: false,
} as const;

export const componentPageSchema = pageSchema(componentSummarySchema);

export const listComponentsQuerySchema = {
  type: "object",
  properties: {
    ...paginationQueryProperties,
    system: { ...slugSchema, description: "Only components of this system" },
  },
  additionalProperties: false,
} as const;

export const componentParamsSchema = {
  type: "object",
  required: ["slug", "componentId"],
  properties: { slug: slugSchema, componentId: slugSchema },
  additionalProperties: false,
} as const;
