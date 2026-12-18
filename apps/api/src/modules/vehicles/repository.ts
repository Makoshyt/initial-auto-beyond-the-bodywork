/**
 * Data access of the vehicles domain (vehicle, technical specs and systems).
 *
 * The PostgreSQL implementation targets the normalized catalog schema (tables
 * `manufacturers`, `vehicles`, `vehicle_specs`, `vehicle_references`, `systems`,
 * `components`); the versioned migrations that create it are a separate task.
 * Every query is parameterized.
 */
import type { IvfLocalizedText, IvfManifest, IvfSpec, IvfStatus } from "../../../../../packages/ivf/src/index.js";
import { manufacturerSlug, type MemoryCatalog } from "../../catalog/memoryCatalog.js";
import { toNumberOrNull, type Queryable } from "../../shared/db.js";
import { pageOf, toPage, type Page, type PageQuery } from "../../shared/pagination.js";

export interface VehicleSummaryRecord {
  slug: string;
  name: IvfLocalizedText | null;
  manufacturer: { slug: string; name: string };
  model: string;
  generation: string;
  version: string;
  yearStart: number;
  yearEnd: number | null;
  /** True when any 3D asset of the package is flagged as demonstrative. */
  demonstration: boolean;
}

export interface SpecRecord {
  key: string;
  label: IvfLocalizedText | null;
  value: number | string;
  unit: string;
  sourceRef: string | null;
  status: IvfStatus;
}

export interface SystemRecord {
  id: string;
  kind: string;
  name: IvfLocalizedText;
  description: IvfLocalizedText | null;
  componentCount: number;
}

export interface VehicleDetailRecord extends VehicleSummaryRecord {
  history: IvfLocalizedText | null;
  specs: SpecRecord[];
  systems: SystemRecord[];
}

export interface VehicleListQuery extends PageQuery {
  /** Manufacturer slug filter. */
  manufacturer?: string | undefined;
}

export interface VehicleRepository {
  list(query: VehicleListQuery): Promise<Page<VehicleSummaryRecord>>;
  findBySlug(slug: string): Promise<VehicleDetailRecord | null>;
  /** Specs with the given keys for each vehicle slug (absent keys are simply missing). */
  findSpecs(vehicleSlugs: readonly string[], keys: readonly string[]): Promise<Map<string, SpecRecord[]>>;
}

// ---------------------------------------------------------------------------
// PostgreSQL
// ---------------------------------------------------------------------------

interface VehicleRow {
  slug: string;
  name: IvfLocalizedText | null;
  history?: IvfLocalizedText | null;
  model: string;
  generation: string;
  version: string;
  year_start: number;
  year_end: number | null;
  demonstration: boolean;
  manufacturer_slug: string;
  manufacturer_name: string;
}

interface SpecRow {
  vehicle_slug?: string;
  key: string;
  label: IvfLocalizedText | null;
  value_text: string | null;
  value_number: string | number | null;
  unit: string;
  status: IvfStatus;
  source_ref: string | null;
}

interface SystemRow {
  id: string;
  kind: string;
  name: IvfLocalizedText;
  description: IvfLocalizedText | null;
  component_count: number | string;
}

const SELECT_VEHICLE = `
  SELECT v.slug, v.name, v.model, v.generation, v.version, v.year_start, v.year_end, v.demonstration,
         m.slug AS manufacturer_slug, m.name AS manufacturer_name`;

const SELECT_SPEC = `
  SELECT v.slug AS vehicle_slug, s.key, s.label, s.value_text, s.value_number, s.unit, s.status,
         r.slug AS source_ref
  FROM vehicle_specs s
  JOIN vehicles v ON v.id = s.vehicle_id
  LEFT JOIN vehicle_references r ON r.id = s.reference_id`;

function vehicleFromRow(row: VehicleRow): VehicleSummaryRecord {
  return {
    slug: row.slug,
    name: row.name ?? null,
    manufacturer: { slug: row.manufacturer_slug, name: row.manufacturer_name },
    model: row.model,
    generation: row.generation,
    version: row.version,
    yearStart: Number(row.year_start),
    yearEnd: toNumberOrNull(row.year_end),
    demonstration: row.demonstration === true,
  };
}

function specFromRow(row: SpecRow): SpecRecord {
  const numeric = toNumberOrNull(row.value_number);
  return {
    key: row.key,
    label: row.label ?? null,
    value: numeric ?? row.value_text ?? "",
    unit: row.unit,
    sourceRef: row.source_ref ?? null,
    status: row.status,
  };
}

export class PgVehicleRepository implements VehicleRepository {
  constructor(private readonly db: Queryable) {}

  async list(query: VehicleListQuery): Promise<Page<VehicleSummaryRecord>> {
    const { rows } = await this.db.query(
      `${SELECT_VEHICLE}
       FROM vehicles v
       JOIN manufacturers m ON m.id = v.manufacturer_id
       WHERE ($1::text IS NULL OR v.slug COLLATE "C" > $1::text)
         AND ($2::text IS NULL OR m.slug = $2::text)
       ORDER BY v.slug COLLATE "C"
       LIMIT $3`,
      [query.cursor ?? null, query.manufacturer ?? null, query.limit + 1],
    );
    return toPage((rows as VehicleRow[]).map(vehicleFromRow), query.limit, (v) => v.slug);
  }

  async findBySlug(slug: string): Promise<VehicleDetailRecord | null> {
    const { rows } = await this.db.query(
      `${SELECT_VEHICLE}, v.history
       FROM vehicles v
       JOIN manufacturers m ON m.id = v.manufacturer_id
       WHERE v.slug = $1`,
      [slug],
    );
    const row = rows[0] as VehicleRow | undefined;
    if (!row) return null;

    const specs = await this.db.query(`${SELECT_SPEC} WHERE v.slug = $1 ORDER BY s.position, s.key`, [slug]);
    const systems = await this.db.query(
      `SELECT sy.slug AS id, sy.kind, sy.name, sy.description, COUNT(c.id)::int AS component_count
       FROM systems sy
       JOIN vehicles v ON v.id = sy.vehicle_id
       LEFT JOIN components c ON c.system_id = sy.id
       WHERE v.slug = $1
       GROUP BY sy.id
       ORDER BY sy.position, sy.slug`,
      [slug],
    );

    return {
      ...vehicleFromRow(row),
      history: row.history ?? null,
      specs: (specs.rows as SpecRow[]).map(specFromRow),
      systems: (systems.rows as SystemRow[]).map((s) => ({
        id: s.id,
        kind: s.kind,
        name: s.name,
        description: s.description ?? null,
        componentCount: Number(s.component_count),
      })),
    };
  }

  async findSpecs(vehicleSlugs: readonly string[], keys: readonly string[]): Promise<Map<string, SpecRecord[]>> {
    const result = new Map<string, SpecRecord[]>();
    if (vehicleSlugs.length === 0 || keys.length === 0) return result;
    const { rows } = await this.db.query(
      `${SELECT_SPEC}
       WHERE v.slug = ANY($1::text[]) AND s.key = ANY($2::text[])
       ORDER BY v.slug, s.position, s.key`,
      [[...vehicleSlugs], [...keys]],
    );
    for (const row of rows as SpecRow[]) {
      const slug = row.vehicle_slug ?? "";
      const list = result.get(slug) ?? [];
      list.push(specFromRow(row));
      result.set(slug, list);
    }
    return result;
  }
}

// ---------------------------------------------------------------------------
// In memory
// ---------------------------------------------------------------------------

function summaryOf(manifest: IvfManifest): VehicleSummaryRecord {
  return {
    slug: manifest.id,
    name: manifest.name ?? null,
    manufacturer: { slug: manufacturerSlug(manifest), name: manifest.vehicle.manufacturer },
    model: manifest.vehicle.model,
    generation: manifest.vehicle.generation,
    version: manifest.vehicle.version,
    yearStart: manifest.vehicle.years.start,
    yearEnd: manifest.vehicle.years.end ?? null,
    demonstration: manifest.assets.some((a) => a.demonstration === true),
  };
}

function specOf(spec: IvfSpec): SpecRecord {
  return {
    key: spec.key,
    label: spec.label ?? null,
    value: spec.value,
    unit: spec.unit,
    sourceRef: spec.sourceRef ?? null,
    status: spec.status,
  };
}

export class MemoryVehicleRepository implements VehicleRepository {
  constructor(private readonly catalog: MemoryCatalog) {}

  async list(query: VehicleListQuery): Promise<Page<VehicleSummaryRecord>> {
    const summaries = this.catalog.vehicles
      .map(summaryOf)
      .filter((v) => query.manufacturer === undefined || v.manufacturer.slug === query.manufacturer);
    return pageOf(summaries, query, (v) => v.slug);
  }

  async findBySlug(slug: string): Promise<VehicleDetailRecord | null> {
    const manifest = this.catalog.findVehicle(slug);
    if (!manifest) return null;
    return {
      ...summaryOf(manifest),
      history: manifest.history ?? null,
      specs: manifest.specs.map(specOf),
      systems: manifest.systems.map((s) => ({
        id: s.id,
        kind: s.kind,
        name: s.name,
        description: s.description ?? null,
        componentCount: manifest.components.filter((c) => c.system === s.id).length,
      })),
    };
  }

  async findSpecs(vehicleSlugs: readonly string[], keys: readonly string[]): Promise<Map<string, SpecRecord[]>> {
    const result = new Map<string, SpecRecord[]>();
    for (const slug of vehicleSlugs) {
      const manifest = this.catalog.findVehicle(slug);
      if (!manifest) continue;
      const specs = manifest.specs.filter((s) => keys.includes(s.key)).map(specOf);
      if (specs.length > 0) result.set(slug, specs);
    }
    return result;
  }
}
