/** Public contract (DTOs + JSON Schemas) of the references domain. */
import { nullableInteger, nullableString, slugSchema } from "../../shared/schemas.js";
import type { ReferenceRecord } from "./repository.js";

export interface ReferenceDto {
  id: string;
  kind: string;
  title: string;
  author: string | null;
  publisher: string | null;
  year: number | null;
  url: string | null;
  accessed: string | null;
  locator: string | null;
}

export interface ReferenceListDto {
  items: ReferenceDto[];
}

export function toReferenceDto(record: ReferenceRecord): ReferenceDto {
  return {
    id: record.id,
    kind: record.kind,
    title: record.title,
    author: record.author,
    publisher: record.publisher,
    year: record.year,
    url: record.url,
    accessed: record.accessed,
    locator: record.locator,
  };
}

export const referenceSchema = {
  type: "object",
  required: ["id", "kind", "title", "author", "publisher", "year", "url", "accessed", "locator"],
  properties: {
    id: slugSchema,
    kind: { type: "string" },
    title: { type: "string" },
    author: nullableString,
    publisher: nullableString,
    year: nullableInteger,
    url: nullableString,
    accessed: nullableString,
    locator: nullableString,
  },
} as const;

export const referenceListSchema = {
  type: "object",
  required: ["items"],
  properties: { items: { type: "array", items: referenceSchema } },
} as const;
