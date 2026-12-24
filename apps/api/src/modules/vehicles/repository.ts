/**
 * Data access of the vehicles domain (vehicle, technical specs and systems).
 *
 * The PostgreSQL implementation reads the schema of `apps/api/migrations`. An API vehicle is
 * one IVF package, i.e. one `vehicle_version` row (the `vehicle` table is the model).
 * Every query is parameterized.
 */
import type { IvfLocalizedText, IvfManifest, IvfSpec, IvfStatus } from "../../../../../packages/ivf/src/index.js";
import { canonicalManifest } from "../../catalog/canonicalManifest.js";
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
  /**
   * The whole IVF manifest in canonical form (see catalog/canonicalManifest.ts), or null when
   * the vehicle does not exist or was imported before the catalog kept complete manifests.
   */
  findManifest(slug: string): Promise<IvfManifest | null>;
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
  SELECT vv.slug, vv.title AS name, vv.history, v.name AS model, g.name AS generation, vv.name AS version,
         vv.year_start, vv.year_end,
         EXISTS (SELECT 1 FROM asset a WHERE a.vehicle_version_id = vv.id AND a.demonstration) AS demonstration,
         m.slug AS manufacturer_slug, m.name AS manufacturer_name
  FROM vehicle_version vv
  JOIN generation g ON g.id = vv.generation_id
  JOIN vehicle v ON v.id = g.vehicle_id
  JOIN manufacturer m ON m.id = v.manufacturer_id`;

const SELECT_SPEC = `
  SELECT vv.slug AS vehicle_slug, s.key, s.label, s.value_text, s.value_number, s.unit, s.status,
         r.slug AS source_ref
  FROM spec s
  JOIN vehicle_version vv ON vv.id = s.vehicle_version_id
  LEFT JOIN reference r ON r.id = s.reference_id`;

/**
 * One statement, so the manifest is a consistent snapshot even while the package is being
 * re-imported. Absent values are NULL columns, removed by jsonb_strip_nulls (IVF has no null);
 * jsonb_agg of no rows is NULL too, hence the COALESCE of the mandatory lists.
 */
const SELECT_MANIFEST = `
  SELECT jsonb_strip_nulls(jsonb_build_object(
    'ivfVersion', vv.ivf_version,
    'id', vv.slug,
    'name', vv.title,
    'history', vv.history,
    'vehicle', jsonb_build_object(
      'manufacturer', m.name, 'model', v.name, 'generation', g.name, 'version', vv.name,
      'years', jsonb_build_object('start', vv.year_start, 'end', vv.year_end)
    ),
    'specs', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'key', s.key, 'label', s.label, 'value', COALESCE(to_jsonb(s.value_number), to_jsonb(s.value_text)),
        'unit', s.unit, 'sourceRef', r.slug, 'status', s.status
      ) ORDER BY s.position, s.key)
      FROM spec s
      LEFT JOIN reference r ON r.id = s.reference_id
      WHERE s.vehicle_version_id = vv.id
    ), '[]'::jsonb),
    'systems', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', sy.slug, 'kind', sy.kind, 'name', sy.name, 'description', sy.description
      ) ORDER BY sy.position, sy.slug)
      FROM mechanical_system sy
      WHERE sy.vehicle_version_id = vv.id
    ), '[]'::jsonb),
    'components', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', c.slug, 'system', csy.slug, 'name', c.name, 'function', c.function, 'description', c.description,
        'status', c.status,
        'sourceRefs', (
          SELECT jsonb_agg(r.slug ORDER BY cr.position, r.slug)
          FROM component_reference cr
          JOIN reference r ON r.id = cr.reference_id
          WHERE cr.component_id = c.id
        ),
        'relations', (
          SELECT jsonb_agg(jsonb_build_object(
            'type', rel.type, 'target', t.slug, 'description', rel.description, 'sourceRef', r.slug,
            'status', rel.status
          ) ORDER BY rel.position)
          FROM component_relation rel
          JOIN component t ON t.id = rel.target_component_id
          LEFT JOIN reference r ON r.id = rel.reference_id
          WHERE rel.component_id = c.id
        ),
        'failureSymptoms', (
          SELECT jsonb_agg(jsonb_build_object(
            'description', fs.description, 'sourceRef', r.slug, 'status', fs.status
          ) ORDER BY fs.position)
          FROM failure_symptom fs
          LEFT JOIN reference r ON r.id = fs.reference_id
          WHERE fs.component_id = c.id
        ),
        'nodeName', c.node_name, 'explodeOffset', c.explode_offset, 'interactions', c.interactions
      ) ORDER BY c.position, c.slug)
      FROM component c
      JOIN mechanical_system csy ON csy.id = c.mechanical_system_id
      WHERE c.vehicle_version_id = vv.id
    ), '[]'::jsonb),
    'cameras', vv.cameras,
    'animations', vv.animations,
    'assets', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', a.slug, 'path', a.path, 'sha256', a.sha256, 'bytes', a.bytes, 'license', l.slug,
        'demonstration', CASE WHEN a.demonstration THEN true END, 'description', a.description
      ) ORDER BY a.position, a.slug)
      FROM asset a
      JOIN license l ON l.id = a.license_id
      WHERE a.vehicle_version_id = vv.id
    ), '[]'::jsonb),
    'licenses', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', l.slug, 'spdx', l.spdx, 'holder', l.holder, 'attribution', l.attribution, 'url', l.url
      ) ORDER BY l.position, l.slug)
      FROM license l
      WHERE l.vehicle_version_id = vv.id
    ), '[]'::jsonb),
    'references', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', r.slug, 'kind', r.kind, 'title', r.title, 'author', r.author, 'publisher', r.publisher,
        'year', r.year, 'url', r.url, 'accessed', to_char(r.accessed, 'YYYY-MM-DD'), 'locator', r.locator
      ) ORDER BY r.position, r.slug)
      FROM reference r
      WHERE r.vehicle_version_id = vv.id
    ), '[]'::jsonb)
  )) AS manifest
  FROM vehicle_version vv
  JOIN generation g ON g.id = vv.generation_id
  JOIN vehicle v ON v.id = g.vehicle_id
  JOIN manufacturer m ON m.id = v.manufacturer_id
  WHERE vv.slug = $1 AND vv.ivf_version IS NOT NULL`;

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
       WHERE ($1::text IS NULL OR vv.slug COLLATE "C" > $1::text)
         AND ($2::text IS NULL OR m.slug = $2::text)
       ORDER BY vv.slug COLLATE "C"
       LIMIT $3`,
      [query.cursor ?? null, query.manufacturer ?? null, query.limit + 1],
    );
    return toPage((rows as VehicleRow[]).map(vehicleFromRow), query.limit, (v) => v.slug);
  }

  async findBySlug(slug: string): Promise<VehicleDetailRecord | null> {
    const { rows } = await this.db.query(`${SELECT_VEHICLE} WHERE vv.slug = $1`, [slug]);
    const row = rows[0] as VehicleRow | undefined;
    if (!row) return null;

    const specs = await this.db.query(`${SELECT_SPEC} WHERE vv.slug = $1 ORDER BY s.position, s.key`, [slug]);
    const systems = await this.db.query(
      `SELECT sy.slug AS id, sy.kind, sy.name, sy.description, COUNT(c.id)::int AS component_count
       FROM mechanical_system sy
       JOIN vehicle_version vv ON vv.id = sy.vehicle_version_id
       LEFT JOIN component c ON c.mechanical_system_id = sy.id
       WHERE vv.slug = $1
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
       WHERE vv.slug = ANY($1::text[]) AND s.key = ANY($2::text[])
       ORDER BY vv.slug, s.position, s.key`,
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

  async findManifest(slug: string): Promise<IvfManifest | null> {
    const { rows } = await this.db.query(SELECT_MANIFEST, [slug]);
    return (rows[0] as { manifest: IvfManifest } | undefined)?.manifest ?? null;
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

  async findManifest(slug: string): Promise<IvfManifest | null> {
    const manifest = this.catalog.findVehicle(slug);
    return manifest ? canonicalManifest(manifest) : null;
  }
}
