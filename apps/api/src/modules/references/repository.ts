/**
 * Data access of the references domain: bibliographic sources cited by a vehicle's
 * specs, components, relations and symptoms. Parameterized queries only.
 */
import type { IvfReference } from "../../../../../packages/ivf/src/index.js";
import type { MemoryCatalog } from "../../catalog/memoryCatalog.js";
import type { Queryable } from "../../shared/db.js";
import { compareKeys } from "../../shared/pagination.js";

export interface ReferenceRecord {
  id: string;
  kind: string;
  title: string;
  author: string | null;
  publisher: string | null;
  year: number | null;
  url: string | null;
  /** ISO date `YYYY-MM-DD`. */
  accessed: string | null;
  locator: string | null;
}

export interface ReferenceRepository {
  /** References of a vehicle sorted by id, or null when the vehicle does not exist. */
  listByVehicle(vehicleSlug: string): Promise<ReferenceRecord[] | null>;
}

interface ReferenceRow {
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

export class PgReferenceRepository implements ReferenceRepository {
  constructor(private readonly db: Queryable) {}

  async listByVehicle(vehicleSlug: string): Promise<ReferenceRecord[] | null> {
    const vehicle = await this.db.query("SELECT id FROM vehicle_version WHERE slug = $1", [vehicleSlug]);
    const row = vehicle.rows[0] as { id: number | string } | undefined;
    if (!row) return null;
    const { rows } = await this.db.query(
      `SELECT r.slug AS id, r.kind, r.title, r.author, r.publisher, r.year, r.url,
              to_char(r.accessed, 'YYYY-MM-DD') AS accessed, r.locator
       FROM reference r
       WHERE r.vehicle_version_id = $1
       ORDER BY r.slug COLLATE "C"`,
      [row.id],
    );
    return (rows as ReferenceRow[]).map((r) => ({
      id: r.id,
      kind: r.kind,
      title: r.title,
      author: r.author ?? null,
      publisher: r.publisher ?? null,
      year: r.year === null || r.year === undefined ? null : Number(r.year),
      url: r.url ?? null,
      accessed: r.accessed ?? null,
      locator: r.locator ?? null,
    }));
  }
}

function referenceRecord(reference: IvfReference): ReferenceRecord {
  return {
    id: reference.id,
    kind: reference.kind,
    title: reference.title,
    author: reference.author ?? null,
    publisher: reference.publisher ?? null,
    year: reference.year ?? null,
    url: reference.url ?? null,
    accessed: reference.accessed ?? null,
    locator: reference.locator ?? null,
  };
}

export class MemoryReferenceRepository implements ReferenceRepository {
  constructor(private readonly catalog: MemoryCatalog) {}

  async listByVehicle(vehicleSlug: string): Promise<ReferenceRecord[] | null> {
    const manifest = this.catalog.findVehicle(vehicleSlug);
    if (!manifest) return null;
    return manifest.references.map(referenceRecord).sort((a, b) => compareKeys(a.id, b.id));
  }
}
