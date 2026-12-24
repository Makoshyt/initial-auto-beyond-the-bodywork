/**
 * Data access of the components domain (components of a vehicle, their mechanical
 * relations, failure symptoms and cited references). Parameterized queries only.
 */
import type { IvfLocalizedText, IvfManifest, IvfStatus } from "../../../../../packages/ivf/src/index.js";
import type { MemoryCatalog } from "../../catalog/memoryCatalog.js";
import type { Queryable } from "../../shared/db.js";
import { compareKeys, pageOf, toPage, type Page, type PageQuery } from "../../shared/pagination.js";

export interface ComponentSummaryRecord {
  id: string;
  system: string;
  name: IvfLocalizedText;
  status: IvfStatus;
}

export interface RelationRecord {
  type: string;
  target: string;
  description: IvfLocalizedText | null;
  sourceRef: string | null;
  status: IvfStatus;
}

export interface FailureSymptomRecord {
  description: IvfLocalizedText;
  sourceRef: string | null;
  status: IvfStatus;
}

export interface ComponentRecord extends ComponentSummaryRecord {
  function: IvfLocalizedText;
  description: IvfLocalizedText;
  nodeName: string;
  sourceRefs: string[];
  relations: RelationRecord[];
  failureSymptoms: FailureSymptomRecord[];
}

export interface ComponentListQuery extends PageQuery {
  /** System id filter. */
  system?: string | undefined;
}

export interface ComponentRepository {
  /** Page of components of a vehicle, or null when the vehicle does not exist. */
  listByVehicle(vehicleSlug: string, query: ComponentListQuery): Promise<Page<ComponentSummaryRecord> | null>;
  /** One component of a vehicle, or null when the vehicle or the component does not exist. */
  findById(vehicleSlug: string, componentId: string): Promise<ComponentRecord | null>;
  /** Slugs (sorted, at most `limit`) of the vehicles that declare a component with this id. */
  findVehicleSlugs(componentId: string, limit: number): Promise<string[]>;
}

// ---------------------------------------------------------------------------
// PostgreSQL
// ---------------------------------------------------------------------------

interface ComponentRow {
  pk?: number | string;
  id: string;
  system: string;
  name: IvfLocalizedText;
  status: IvfStatus;
  function?: IvfLocalizedText;
  description?: IvfLocalizedText;
  node_name?: string;
}

interface RelationRow {
  type: string;
  target: string;
  description: IvfLocalizedText | null;
  source_ref: string | null;
  status: IvfStatus | null;
}

interface SymptomRow {
  description: IvfLocalizedText;
  source_ref: string | null;
  status: IvfStatus;
}

export class PgComponentRepository implements ComponentRepository {
  constructor(private readonly db: Queryable) {}

  private async vehicleId(slug: string): Promise<number | string | null> {
    const { rows } = await this.db.query("SELECT id FROM vehicle_version WHERE slug = $1", [slug]);
    const row = rows[0] as { id: number | string } | undefined;
    return row ? row.id : null;
  }

  async listByVehicle(vehicleSlug: string, query: ComponentListQuery): Promise<Page<ComponentSummaryRecord> | null> {
    const vehicleId = await this.vehicleId(vehicleSlug);
    if (vehicleId === null) return null;
    const { rows } = await this.db.query(
      `SELECT c.slug AS id, sy.slug AS system, c.name, c.status
       FROM component c
       JOIN mechanical_system sy ON sy.id = c.mechanical_system_id
       WHERE c.vehicle_version_id = $1
         AND ($2::text IS NULL OR c.slug COLLATE "C" > $2::text)
         AND ($3::text IS NULL OR sy.slug = $3::text)
       ORDER BY c.slug COLLATE "C"
       LIMIT $4`,
      [vehicleId, query.cursor ?? null, query.system ?? null, query.limit + 1],
    );
    const items = (rows as ComponentRow[]).map((r) => ({ id: r.id, system: r.system, name: r.name, status: r.status }));
    return toPage(items, query.limit, (c) => c.id);
  }

  async findById(vehicleSlug: string, componentId: string): Promise<ComponentRecord | null> {
    const { rows } = await this.db.query(
      `SELECT c.id AS pk, c.slug AS id, sy.slug AS system, c.name, c.status, c.function, c.description, c.node_name
       FROM component c
       JOIN mechanical_system sy ON sy.id = c.mechanical_system_id
       JOIN vehicle_version vv ON vv.id = c.vehicle_version_id
       WHERE vv.slug = $1 AND c.slug = $2`,
      [vehicleSlug, componentId],
    );
    const row = rows[0] as ComponentRow | undefined;
    if (!row || row.pk === undefined) return null;

    const refs = await this.db.query(
      `SELECT r.slug
       FROM component_reference cr
       JOIN reference r ON r.id = cr.reference_id
       WHERE cr.component_id = $1
       ORDER BY cr.position, r.slug`,
      [row.pk],
    );
    const relations = await this.db.query(
      `SELECT rel.type, t.slug AS target, rel.description, r.slug AS source_ref, rel.status
       FROM component_relation rel
       JOIN component t ON t.id = rel.target_component_id
       LEFT JOIN reference r ON r.id = rel.reference_id
       WHERE rel.component_id = $1
       ORDER BY rel.position`,
      [row.pk],
    );
    const symptoms = await this.db.query(
      `SELECT fs.description, r.slug AS source_ref, fs.status
       FROM failure_symptom fs
       LEFT JOIN reference r ON r.id = fs.reference_id
       WHERE fs.component_id = $1
       ORDER BY fs.position`,
      [row.pk],
    );

    return {
      id: row.id,
      system: row.system,
      name: row.name,
      status: row.status,
      function: row.function ?? { en: "" },
      description: row.description ?? { en: "" },
      nodeName: row.node_name ?? "",
      sourceRefs: (refs.rows as { slug: string }[]).map((r) => r.slug),
      relations: (relations.rows as RelationRow[]).map((r) => ({
        type: r.type,
        target: r.target,
        description: r.description ?? null,
        sourceRef: r.source_ref ?? null,
        status: r.status ?? "unverified",
      })),
      failureSymptoms: (symptoms.rows as SymptomRow[]).map((s) => ({
        description: s.description,
        sourceRef: s.source_ref ?? null,
        status: s.status,
      })),
    };
  }

  async findVehicleSlugs(componentId: string, limit: number): Promise<string[]> {
    const { rows } = await this.db.query(
      `SELECT vv.slug
       FROM component c
       JOIN vehicle_version vv ON vv.id = c.vehicle_version_id
       WHERE c.slug = $1
       ORDER BY vv.slug COLLATE "C"
       LIMIT $2`,
      [componentId, limit],
    );
    return (rows as { slug: string }[]).map((r) => r.slug);
  }
}

// ---------------------------------------------------------------------------
// In memory
// ---------------------------------------------------------------------------

function componentRecord(component: IvfManifest["components"][number]): ComponentRecord {
  return {
    id: component.id,
    system: component.system,
    name: component.name,
    status: component.status,
    function: component.function,
    description: component.description,
    nodeName: component.nodeName,
    sourceRefs: [...(component.sourceRefs ?? [])],
    relations: (component.relations ?? []).map((r) => ({
      type: r.type,
      target: r.target,
      description: r.description ?? null,
      sourceRef: r.sourceRef ?? null,
      // Premise: anything not explicitly reviewed is unverified.
      status: r.status ?? "unverified",
    })),
    failureSymptoms: (component.failureSymptoms ?? []).map((s) => ({
      description: s.description,
      sourceRef: s.sourceRef ?? null,
      status: s.status,
    })),
  };
}

export class MemoryComponentRepository implements ComponentRepository {
  constructor(private readonly catalog: MemoryCatalog) {}

  async listByVehicle(vehicleSlug: string, query: ComponentListQuery): Promise<Page<ComponentSummaryRecord> | null> {
    const manifest = this.catalog.findVehicle(vehicleSlug);
    if (!manifest) return null;
    const items = manifest.components
      .filter((c) => query.system === undefined || c.system === query.system)
      .map((c) => ({ id: c.id, system: c.system, name: c.name, status: c.status }))
      .sort((a, b) => compareKeys(a.id, b.id));
    return pageOf(items, query, (c) => c.id);
  }

  async findById(vehicleSlug: string, componentId: string): Promise<ComponentRecord | null> {
    const component = this.catalog.findVehicle(vehicleSlug)?.components.find((c) => c.id === componentId);
    return component ? componentRecord(component) : null;
  }

  async findVehicleSlugs(componentId: string, limit: number): Promise<string[]> {
    return this.catalog.vehicles
      .filter((v) => v.components.some((c) => c.id === componentId))
      .slice(0, limit)
      .map((v) => v.id);
  }
}
