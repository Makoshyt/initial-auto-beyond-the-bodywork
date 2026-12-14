/**
 * IVF 0.1 manifest validator: JSON Schema (Ajv, draft 2020-12) + semantic checks.
 *
 * The module is isomorphic (no `node:` imports) so the frontend can reuse it.
 * Errors always carry a JSON Pointer (RFC 6901) `path` to the offending value.
 */
import Ajv2020 from "ajv/dist/2020.js";
import type { ErrorObject, SchemaObject, ValidateFunction } from "ajv";
import addFormats from "ajv-formats";
import schema from "../schema/ivf-0.1.schema.json" with { type: "json" };
import { IVF_LIMITS } from "./limits.js";
import type { IvfManifest } from "./types.js";

export type IvfErrorKind = "json" | "size" | "schema" | "semantic";

export interface IvfValidationError {
  /** JSON Pointer to the offending value ("" is the manifest root). */
  path: string;
  message: string;
  kind: IvfErrorKind;
}

export interface IvfValidationResult {
  valid: boolean;
  errors: IvfValidationError[];
  /** Present only when `valid` is true. */
  manifest?: IvfManifest;
}

export interface ValidateOptions {
  /**
   * Size of the manifest source in bytes. When omitted, `validateManifest`
   * measures the compact JSON serialization of the value.
   */
  sourceBytes?: number;
}

/** Upper bound of reported errors (keeps output bounded for hostile inputs). */
export const MAX_REPORTED_ERRORS = 100;

let compiled: ValidateFunction | undefined;

function schemaValidator(): ValidateFunction {
  if (!compiled) {
    // strictTypes is off because if/then branches intentionally omit "type" (see D19).
    const ajv = new Ajv2020({ allErrors: true, strictTypes: false });
    addFormats(ajv);
    compiled = ajv.compile(schema as SchemaObject);
  }
  return compiled;
}

/** Escapes one JSON Pointer reference token. */
export function pointerToken(token: string | number): string {
  return String(token).replace(/~/g, "~0").replace(/\//g, "~1");
}

function pointer(...tokens: (string | number)[]): string {
  return tokens.map((t) => `/${pointerToken(t)}`).join("");
}

function utf8Bytes(text: string): number {
  return new TextEncoder().encode(text).length;
}

function sizeError(bytes: number): IvfValidationError {
  return {
    path: "",
    kind: "size",
    message: `manifest has ${bytes} bytes; the limit is ${IVF_LIMITS.manifestBytes} bytes`,
  };
}

function fromAjv(error: ErrorObject): IvfValidationError | undefined {
  // "if" only says "must match then"; the "then" branch error carries the detail.
  if (error.keyword === "if") return undefined;
  const params = error.params as Record<string, unknown>;
  if (error.keyword === "additionalProperties" && typeof params["additionalProperty"] === "string") {
    return {
      path: error.instancePath + pointer(params["additionalProperty"]),
      kind: "schema",
      message: "property is not allowed by IVF 0.1",
    };
  }
  if (error.keyword === "required" && typeof params["missingProperty"] === "string") {
    return {
      path: error.instancePath + pointer(params["missingProperty"]),
      kind: "schema",
      message: "required property is missing",
    };
  }
  return { path: error.instancePath, kind: "schema", message: error.message ?? `failed "${error.keyword}"` };
}

/**
 * Lexical confinement check of an asset path: true when the relative path stays
 * inside the package directory. `procedural:<id>` paths are not files and are accepted.
 */
export function isConfinedAssetPath(path: string): boolean {
  if (/^procedural:[a-z0-9]+(?:-[a-z0-9]+)*$/.test(path)) return true;
  if (path.length === 0 || path.startsWith("/") || /[\\:%\u0000-\u001F\u007F]/.test(path)) return false;
  const segments = path.split("/");
  return segments.every((s) => s !== "" && s !== "." && s !== "..");
}

function checkUnique(
  items: readonly { id: string }[] | undefined,
  section: string,
  errors: IvfValidationError[],
): Set<string> {
  const seen = new Set<string>();
  items?.forEach((item, index) => {
    if (seen.has(item.id)) {
      errors.push({ path: pointer(section, index, "id"), kind: "semantic", message: `duplicate id "${item.id}" in ${section}` });
    }
    seen.add(item.id);
  });
  return seen;
}

/** Cross-reference and consistency checks. Assumes the manifest already matches the schema. */
export function semanticErrors(manifest: IvfManifest): IvfValidationError[] {
  const errors: IvfValidationError[] = [];
  const add = (path: string, message: string) => errors.push({ path, kind: "semantic", message });

  const systems = checkUnique(manifest.systems, "systems", errors);
  const components = checkUnique(manifest.components, "components", errors);
  checkUnique(manifest.cameras, "cameras", errors);
  checkUnique(manifest.animations, "animations", errors);
  checkUnique(manifest.assets, "assets", errors);
  const licenses = checkUnique(manifest.licenses, "licenses", errors);
  const references = checkUnique(manifest.references, "references", errors);

  const checkRef = (ref: string | undefined, path: string) => {
    if (ref !== undefined && !references.has(ref)) add(path, `sourceRef "${ref}" is not declared in references`);
  };

  const { years } = manifest.vehicle;
  if (years.end !== undefined && years.end < years.start) {
    add("/vehicle/years/end", "end year must not be before start year");
  }

  const specKeys = new Set<string>();
  manifest.specs.forEach((spec, i) => {
    if (specKeys.has(spec.key)) add(pointer("specs", i, "key"), `duplicate spec key "${spec.key}"`);
    specKeys.add(spec.key);
    checkRef(spec.sourceRef, pointer("specs", i, "sourceRef"));
  });

  const nodeNames = new Set<string>();
  manifest.components.forEach((component, i) => {
    if (!systems.has(component.system)) {
      add(pointer("components", i, "system"), `system "${component.system}" is not declared in systems`);
    }
    if (nodeNames.has(component.nodeName)) {
      add(pointer("components", i, "nodeName"), `duplicate nodeName "${component.nodeName}"`);
    }
    nodeNames.add(component.nodeName);
    component.sourceRefs?.forEach((ref, j) => checkRef(ref, pointer("components", i, "sourceRefs", j)));
    component.relations?.forEach((relation, j) => {
      const base = ["components", i, "relations", j] as const;
      if (!components.has(relation.target)) {
        add(pointer(...base, "target"), `relation target "${relation.target}" is not a declared component`);
      } else if (relation.target === component.id) {
        add(pointer(...base, "target"), "a component cannot relate to itself");
      }
      checkRef(relation.sourceRef, pointer(...base, "sourceRef"));
    });
    component.failureSymptoms?.forEach((symptom, j) =>
      checkRef(symptom.sourceRef, pointer("components", i, "failureSymptoms", j, "sourceRef")),
    );
  });

  manifest.cameras?.forEach((camera, i) => {
    if (camera.minDistance !== undefined && camera.maxDistance !== undefined && camera.minDistance > camera.maxDistance) {
      add(pointer("cameras", i, "minDistance"), "minDistance must not exceed maxDistance");
    }
  });

  manifest.animations?.forEach((animation, i) => {
    animation.targets.forEach((target, j) => {
      if (!components.has(target)) {
        add(pointer("animations", i, "targets", j), `animation target "${target}" is not a declared component`);
      }
    });
    const params = animation.params;
    if (params?.firingOrder && params.cylinders !== undefined) {
      if (params.firingOrder.length !== params.cylinders) {
        add(pointer("animations", i, "params", "firingOrder"), "firingOrder must list every cylinder exactly once");
      }
      params.firingOrder.forEach((cyl, j) => {
        if (cyl > params.cylinders!) {
          add(pointer("animations", i, "params", "firingOrder", j), `cylinder ${cyl} exceeds cylinders (${params.cylinders})`);
        }
      });
    }
  });

  manifest.assets.forEach((asset, i) => {
    if (!isConfinedAssetPath(asset.path)) {
      add(pointer("assets", i, "path"), "asset path must stay inside the package directory");
    }
    if (!licenses.has(asset.license)) {
      add(pointer("assets", i, "license"), `license "${asset.license}" is not declared in licenses`);
    }
  });

  return errors;
}

function finish(errors: IvfValidationError[], manifest?: IvfManifest): IvfValidationResult {
  if (errors.length === 0 && manifest) return { valid: true, errors: [], manifest };
  if (errors.length > MAX_REPORTED_ERRORS) {
    const omitted = errors.length - MAX_REPORTED_ERRORS;
    errors = errors.slice(0, MAX_REPORTED_ERRORS);
    errors.push({ path: "", kind: errors[0]?.kind ?? "schema", message: `${omitted} more error(s) omitted` });
  }
  return { valid: false, errors };
}

/**
 * Validates a parsed manifest: size limit, JSON Schema and semantic checks.
 * Semantic checks run only when the schema passes (their input shape is then guaranteed).
 */
export function validateManifest(value: unknown, options: ValidateOptions = {}): IvfValidationResult {
  let bytes = options.sourceBytes;
  if (bytes === undefined) {
    let serialized: string | undefined;
    try {
      serialized = JSON.stringify(value);
    } catch {
      return finish([{ path: "", kind: "json", message: "manifest is not serializable as JSON" }]);
    }
    bytes = serialized === undefined ? 0 : utf8Bytes(serialized);
  }
  if (bytes > IVF_LIMITS.manifestBytes) return finish([sizeError(bytes)]);

  const validate = schemaValidator();
  if (!validate(value)) {
    const errors = (validate.errors ?? []).map(fromAjv).filter((e): e is IvfValidationError => e !== undefined);
    return finish(errors.length > 0 ? errors : [{ path: "", kind: "schema", message: "manifest does not match IVF 0.1" }]);
  }
  const manifest = value as IvfManifest;
  return finish(semanticErrors(manifest), manifest);
}

/** Validates the raw text of `manifest.json` (size is checked before parsing). */
export function validateManifestText(text: string): IvfValidationResult {
  const bytes = utf8Bytes(text);
  if (bytes > IVF_LIMITS.manifestBytes) return finish([sizeError(bytes)]);
  let value: unknown;
  try {
    value = JSON.parse(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    return finish([{ path: "", kind: "json", message: `invalid JSON: ${detail}` }]);
  }
  return validateManifest(value, { sourceBytes: bytes });
}
