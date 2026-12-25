/**
 * JSON Schemas shared by the route definitions (input validation and response
 * serialization). They follow the IVF limits so the API never accepts identifiers
 * that a valid package could not contain.
 */
import { PROBLEM_CONTENT_TYPE } from "./errors.js";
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
  limit: {
    type: "integer",
    minimum: 1,
    maximum: PAGE_LIMIT_MAX,
    default: PAGE_LIMIT_DEFAULT,
    description: "Maximum number of items in the page",
  },
  cursor: { ...slugSchema, description: "`nextCursor` of the previous page" },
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

/** Problem document of `errors.ts` (RFC 9457). */
export const problemSchema = {
  type: "object",
  required: ["type", "title", "status"],
  properties: {
    type: { type: "string" },
    title: { type: "string" },
    status: { type: "integer" },
    detail: { type: "string" },
    instance: { type: "string" },
    errors: {
      type: "array",
      items: {
        type: "object",
        required: ["in", "path", "message"],
        properties: {
          in: { type: "string" },
          path: { type: "string" },
          message: { type: "string" },
        },
      },
    },
  },
} as const;

const PROBLEM_DESCRIPTIONS = {
  400: "A parameter is invalid or unknown; `errors` says which one",
  404: "The resource does not exist",
  409: "The id exists in more than one vehicle",
  429: "Too many requests from this client",
  500: "Unexpected failure",
  503: "The catalog database is unavailable",
} as const;

function problemResponse(status: keyof typeof PROBLEM_DESCRIPTIONS, headers?: object): object {
  return {
    description: PROBLEM_DESCRIPTIONS[status],
    ...(headers ? { headers } : {}),
    content: { [PROBLEM_CONTENT_TYPE]: { schema: problemSchema } },
  };
}

/**
 * `response` schemas of a route: the 200 body, the problems the route can answer and the ones
 * common to every route (429 and 500).
 */
export function responses(
  description: string,
  schema: object,
  problems: readonly (400 | 404 | 409 | 503)[] = [],
): Record<number, object> {
  return {
    // @fastify/swagger reads the description of the response from this extension.
    200: { ...schema, "x-response-description": description },
    ...Object.fromEntries(problems.map((status) => [status, problemResponse(status)])),
    429: problemResponse(429, {
      "Retry-After": { type: "integer", description: "Seconds to wait before the next request" },
    }),
    500: problemResponse(500),
  };
}

export const slugParamsSchema = {
  type: "object",
  required: ["slug"],
  properties: { slug: slugSchema },
  additionalProperties: false,
} as const;
