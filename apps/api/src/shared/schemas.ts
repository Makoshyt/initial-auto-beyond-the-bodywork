/**
 * JSON Schemas shared by the route definitions (input validation and response
 * serialization). They follow the IVF limits so the API never accepts identifiers
 * that a valid package could not contain.
 */
import { PAGE_LIMIT_DEFAULT, PAGE_LIMIT_MAX } from "./pagination.js";

export const SLUG_PATTERN = "^[a-z0-9]+(?:-[a-z0-9]+)*$";

export const slugSchema = {
  type: "string",
  minLength: 1,
  maxLength: 64,
  pattern: SLUG_PATTERN,
} as const;

export const statusSchema = { type: "string", enum: ["verified", "unverified"] } as const;

/** Localized text: `en` is mandatory, other locales are optional. */
export const localizedTextSchema = {
  type: "object",
  required: ["en"],
  properties: { en: { type: "string" } },
  additionalProperties: { type: "string" },
} as const;

export const nullableLocalizedTextSchema = {
  anyOf: [localizedTextSchema, { type: "null" }],
} as const;

export const nullableString = { type: ["string", "null"] } as const;
export const nullableInteger = { type: ["integer", "null"] } as const;

/** `limit` + `cursor` query parameters of every paginated listing. */
export const paginationQueryProperties = {
  limit: { type: "integer", minimum: 1, maximum: PAGE_LIMIT_MAX, default: PAGE_LIMIT_DEFAULT },
  cursor: slugSchema,
} as const;

export function pageSchema(itemSchema: object): object {
  return {
    type: "object",
    required: ["items", "nextCursor"],
    properties: {
      items: { type: "array", items: itemSchema },
      nextCursor: nullableString,
    },
  };
}

export const slugParamsSchema = {
  type: "object",
  required: ["slug"],
  properties: { slug: slugSchema },
  additionalProperties: false,
} as const;
