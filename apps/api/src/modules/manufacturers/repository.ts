/**
 * Data access of the manufacturers domain.
 *
 * `PgManufacturerRepository` reads PostgreSQL with parameterized queries only;
 * `MemoryManufacturerRepository` reads a MemoryCatalog (tests and reference behavior).
 */
import type { MemoryCatalog } from "../../catalog/memoryCatalog.js";
import { manufacturerSlug } from "../../catalog/memoryCatalog.js";
import type { Queryable } from "../../shared/db.js";
import { pageOf, toPage, type Page, type PageQuery } from "../../shared/pagination.js";

export interface ManufacturerRecord {
  slug: string;
  name: string;
  vehicleCount: number;
}

export interface ManufacturerRepository {
  list(query: PageQuery): Promise<Page<ManufacturerRecord>>;
  findBySlug(slug: string): Promise<ManufacturerRecord | null>;
}

interface ManufacturerRow {
  slug: string;
  name: string;
  vehicle_count: number | string;
}

const SELECT_MANUFACTURER = `
  SELECT m.slug, m.name, COUNT(vv.id)::int AS vehicle_count
  FROM manufacturer m
  LEFT JOIN vehicle v ON v.manufacturer_id = m.id
  LEFT JOIN generation g ON g.vehicle_id = v.id
  LEFT JOIN vehicle_version vv ON vv.generation_id = g.id`;

function fromRow(row: ManufacturerRow): ManufacturerRecord {
  return { slug: row.slug, name: row.name, vehicleCount: Number(row.vehicle_count) };
}

export class PgManufacturerRepository implements ManufacturerRepository {
  constructor(private readonly db: Queryable) {}

  async list(query: PageQuery): Promise<Page<ManufacturerRecord>> {
    const { rows } = await this.db.query(
      `${SELECT_MANUFACTURER}
       WHERE ($1::text IS NULL OR m.slug COLLATE "C" > $1::text)
       GROUP BY m.id, m.slug, m.name
       ORDER BY m.slug COLLATE "C"
       LIMIT $2`,
      [query.cursor ?? null, query.limit + 1],
    );
    return toPage((rows as ManufacturerRow[]).map(fromRow), query.limit, (m) => m.slug);
  }

  async findBySlug(slug: string): Promise<ManufacturerRecord | null> {
    const { rows } = await this.db.query(
      `${SELECT_MANUFACTURER}
       WHERE m.slug = $1
       GROUP BY m.id, m.slug, m.name`,
      [slug],
    );
    const row = rows[0] as ManufacturerRow | undefined;
    return row ? fromRow(row) : null;
  }
}

export class MemoryManufacturerRepository implements ManufacturerRepository {
  constructor(private readonly catalog: MemoryCatalog) {}

  private records(): ManufacturerRecord[] {
    return this.catalog.manufacturers.map((m) => ({
      slug: m.slug,
      name: m.name,
      vehicleCount: this.catalog.vehicles.filter((v) => manufacturerSlug(v) === m.slug).length,
    }));
  }

  async list(query: PageQuery): Promise<Page<ManufacturerRecord>> {
    return pageOf(this.records(), query, (m) => m.slug);
  }

  async findBySlug(slug: string): Promise<ManufacturerRecord | null> {
    return this.records().find((m) => m.slug === slug) ?? null;
  }
}
