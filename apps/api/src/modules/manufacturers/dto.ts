/**
 * Public contract (DTOs + JSON Schemas) of the manufacturers domain.
 * Response schemas also act as an allow-list: fields not declared here are never serialized.
 */
import { pageSchema, paginationQueryProperties, slugSchema } from "../../shared/schemas.js";
import type { ManufacturerRecord } from "./repository.js";

export interface ManufacturerDto {
  slug: string;
  name: string;
  vehicleCount: number;
}

export interface ListManufacturersQuery {
  limit: number;
  cursor?: string;
}

export function toManufacturerDto(record: ManufacturerRecord): ManufacturerDto {
  return { slug: record.slug, name: record.name, vehicleCount: record.vehicleCount };
}

export const manufacturerSchema = {
  type: "object",
  required: ["slug", "name", "vehicleCount"],
  properties: {
    slug: slugSchema,
    name: { type: "string" },
    vehicleCount: { type: "integer", minimum: 0 },
  },
} as const;

export const listManufacturersQuerySchema = {
  type: "object",
  properties: paginationQueryProperties,
  additionalProperties: false,
} as const;

export const manufacturerPageSchema = pageSchema(manufacturerSchema);
