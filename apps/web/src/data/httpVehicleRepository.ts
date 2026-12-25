/**
 * HttpVehicleRepository: VehicleRepository over the catalog API (D11).
 *
 * - `getVehicle` reads `/vehicles/:slug/ivf` and validates the manifest with the same IVF
 *   validator as the static repository; the API is never trusted blindly (D10).
 * - `listVehicles` reads every page of `/vehicles`. A summary is not a manifest, so each one
 *   is placed in a minimal manifest and goes through the same validator. Invalid items are
 *   logged and left out, like invalid bundled packages.
 * - Each request has a timeout (AbortController) that also covers reading the body.
 * - Results are cached in memory until the page is reloaded; simultaneous calls share one
 *   request. Failures, unknown ids and invalid packages are not cached, so retrying works.
 *
 * Network and protocol failures reject with VehicleRepositoryError; they are never replaced
 * by bundled data, which could differ from the catalog.
 */
import { IVF_VERSION, type IvfValidationError, validateManifest } from "../../../../packages/ivf/src/index.js";
import { isValidVehicleId } from "../vehicleId.js";
import { type InvalidPackageLogger, logInvalidPackage, resolveIvfPackage } from "./staticIvfRepository";
import {
  compareSummaries,
  GARAGE_SPEC_KEYS,
  toVehicleSummary,
  type VehicleLookup,
  type VehicleRepository,
  type VehicleSummary,
} from "./vehicleRepository";

export const DEFAULT_TIMEOUT_MS = 8_000;
/** Largest page accepted by the API. */
export const PAGE_SIZE = 50;
/** Safety stop against a server that never ends the pagination. */
export const MAX_PAGES = 100;

export type VehicleRepositoryErrorKind = "timeout" | "network" | "http" | "invalid-response";

export class VehicleRepositoryError extends Error {
  constructor(
    readonly kind: VehicleRepositoryErrorKind,
    message: string,
    /** HTTP status, only when `kind` is `http`. */
    readonly status?: number,
  ) {
    super(message);
    this.name = "VehicleRepositoryError";
  }
}

export type FetchLike = (input: string, init: RequestInit) => Promise<Response>;

export interface HttpVehicleRepositoryOptions {
  fetch?: FetchLike;
  timeoutMs?: number;
  onInvalid?: InvalidPackageLogger;
}

type JsonObject = Record<string, unknown>;

function asObject(value: unknown): JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as JsonObject) : {};
}

/** Copies the listed properties; the API writes absent values as null, IVF omits them. */
function pick(source: JsonObject, keys: readonly string[]): JsonObject {
  return Object.fromEntries(
    keys.filter((key) => source[key] !== undefined && source[key] !== null).map((key) => [key, source[key]]),
  );
}

type ParsedSummary = { ok: true; summary: VehicleSummary } | { ok: false; id: string; errors: IvfValidationError[] };

/**
 * Validates one item of `GET /vehicles`. The parts of the manifest that a summary does not
 * have are filled with placeholders that exist only for the validation and are never returned.
 */
export function parseVehicleSummary(value: unknown): ParsedSummary {
  const dto = asObject(value);
  const keySpecs = asObject(dto["keySpecs"]);
  const specs = Object.keys(GARAGE_SPEC_KEYS)
    .filter((column) => keySpecs[column] !== undefined && keySpecs[column] !== null)
    .map((column) => pick(asObject(keySpecs[column]), ["key", "label", "value", "unit", "sourceRef", "status"]));
  const sourceRefs = [...new Set(specs.map((spec) => spec["sourceRef"]).filter((ref) => ref !== undefined))];
  const text = { en: "-" };

  const result = validateManifest({
    ivfVersion: IVF_VERSION,
    id: dto["slug"],
    ...pick(dto, ["name"]),
    vehicle: {
      ...pick(dto, ["model", "generation", "version"]),
      manufacturer: asObject(dto["manufacturer"])["name"],
      years: pick(asObject(dto["years"]), ["start", "end"]),
    },
    specs,
    systems: [{ id: "listing", kind: "body", name: text }],
    components: [
      {
        id: "listing",
        system: "listing",
        name: text,
        function: text,
        description: text,
        nodeName: "listing",
        status: "unverified",
      },
    ],
    // `?? null` makes a missing flag invalid: demonstrative geometry must never go unlabelled.
    assets: [
      { id: "listing", path: "procedural:listing", license: "listing", demonstration: dto["demonstration"] ?? null },
    ],
    licenses: [{ id: "listing", spdx: "MIT", holder: "-" }],
    references: sourceRefs.map((id) => ({ id, kind: "other", title: "-" })),
  });

  if (result.valid && result.manifest) return { ok: true, summary: toVehicleSummary(result.manifest) };
  const slug = dto["slug"];
  const id = typeof slug === "string" && isValidVehicleId(slug) ? slug : "unknown";
  return { ok: false, id, errors: result.errors };
}

export class HttpVehicleRepository implements VehicleRepository {
  private readonly fetch: FetchLike;
  private readonly timeoutMs: number;
  private readonly onInvalid: InvalidPackageLogger;
  private readonly vehicles = new Map<string, Promise<VehicleLookup>>();
  private list: Promise<VehicleSummary[]> | undefined;

  /** @param baseUrl versioned API root without trailing slash, e.g. `https://host/api/v1`. */
  constructor(
    private readonly baseUrl: string,
    options: HttpVehicleRepositoryOptions = {},
  ) {
    // Resolved on each call: `fetch` must be called on the global object.
    this.fetch = options.fetch ?? ((input, init) => globalThis.fetch(input, init));
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.onInvalid = options.onInvalid ?? logInvalidPackage;
  }

  async listVehicles(): Promise<VehicleSummary[]> {
    if (!this.list) {
      const request = this.loadList();
      this.list = request;
      request.catch(() => {
        if (this.list === request) this.list = undefined;
      });
    }
    // A copy, so callers cannot change the cached list.
    return [...(await this.list)];
  }

  async getVehicle(vehicleId: string | undefined): Promise<VehicleLookup> {
    if (!isValidVehicleId(vehicleId)) return { status: "not-found", vehicleId: vehicleId ?? "" };
    const cached = this.vehicles.get(vehicleId);
    if (cached) return cached;

    const request = this.loadVehicle(vehicleId);
    this.vehicles.set(vehicleId, request);
    const forget = () => {
      if (this.vehicles.get(vehicleId) === request) this.vehicles.delete(vehicleId);
    };
    request.then((lookup) => {
      if (lookup.status !== "ok") forget();
    }, forget);
    return request;
  }

  private async loadVehicle(vehicleId: string): Promise<VehicleLookup> {
    let body: unknown;
    try {
      body = await this.getJson(`/vehicles/${encodeURIComponent(vehicleId)}/ivf`);
    } catch (error) {
      if (error instanceof VehicleRepositoryError && error.status === 404) return { status: "not-found", vehicleId };
      throw error;
    }
    const lookup = resolveIvfPackage(vehicleId, { [vehicleId]: body });
    if (lookup.status === "invalid") this.onInvalid(vehicleId, lookup.errors);
    return lookup;
  }

  private async loadList(): Promise<VehicleSummary[]> {
    const summaries = new Map<string, VehicleSummary>();
    let cursor: string | null = null;
    for (let page = 0; page < MAX_PAGES; page += 1) {
      const query: string = cursor === null ? "" : `&cursor=${encodeURIComponent(cursor)}`;
      const body = asObject(await this.getJson(`/vehicles?limit=${PAGE_SIZE}${query}`));
      const items = body["items"];
      if (!Array.isArray(items)) throw new VehicleRepositoryError("invalid-response", "the vehicle page has no items");

      for (const item of items) {
        const parsed = parseVehicleSummary(item);
        if (parsed.ok) summaries.set(parsed.summary.id, parsed.summary);
        else this.onInvalid(parsed.id, parsed.errors);
      }

      const next = body["nextCursor"];
      if (next === null) return [...summaries.values()].sort(compareSummaries);
      // Pages are sorted by slug, so a cursor that does not advance would loop forever.
      if (typeof next !== "string" || !isValidVehicleId(next) || (cursor !== null && next <= cursor)) {
        throw new VehicleRepositoryError("invalid-response", "the vehicle page has an invalid cursor");
      }
      cursor = next;
    }
    throw new VehicleRepositoryError("invalid-response", `the vehicle list has more than ${MAX_PAGES} pages`);
  }

  private async getJson(path: string): Promise<unknown> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    let text: string;
    try {
      const response = await this.fetch(`${this.baseUrl}${path}`, {
        signal: controller.signal,
        headers: { Accept: "application/json" },
        credentials: "omit",
      });
      if (!response.ok) {
        throw new VehicleRepositoryError("http", `the catalog API answered ${response.status}`, response.status);
      }
      text = await response.text();
    } catch (error) {
      if (error instanceof VehicleRepositoryError) throw error;
      if (controller.signal.aborted) {
        throw new VehicleRepositoryError("timeout", `the catalog API did not answer in ${this.timeoutMs} ms`);
      }
      throw new VehicleRepositoryError("network", "the catalog API could not be reached");
    } finally {
      clearTimeout(timer);
    }
    try {
      return JSON.parse(text) as unknown;
    } catch {
      throw new VehicleRepositoryError("invalid-response", "the catalog API did not answer with JSON");
    }
  }
}
