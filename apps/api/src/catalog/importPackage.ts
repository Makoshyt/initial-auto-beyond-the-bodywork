/**
 * Writes one validated IVF package to PostgreSQL, in one transaction.
 *
 * Shared rows (manufacturer, vehicle, generation, engine) and the vehicle_version are
 * upserted by their natural keys, so their ids are stable. The content owned by the
 * version is replaced: whatever left the manifest also leaves the database, and importing
 * the same package again produces the same catalog.
 *
 * Every SQL text below is a constant. Package data only travels as parameters; lists go as
 * one JSON parameter expanded by jsonb_to_recordset.
 */
import type { IvfManifest } from "../../../../packages/ivf/src/index.js";
import type { Queryable } from "../shared/db.js";
import { slugify } from "../shared/slug.js";
import { canonicalManifest } from "./canonicalManifest.js";
import { manufacturerSlug } from "./memoryCatalog.js";

/** Arbitrary constant: serializes concurrent imports (they upsert the same shared rows). */
const LOCK_KEY = 860_441_002;

/** Spec that names the engine; the same key is shown in the garage. */
const ENGINE_CODE_KEY = "engine.code";

/** A valid manifest that the catalog cannot represent. `path` is a JSON Pointer. */
export class PackageImportError extends Error {
  constructor(
    readonly path: string,
    message: string,
  ) {
    super(message);
    this.name = "PackageImportError";
  }
}

const UPSERT_MANUFACTURER = `
  INSERT INTO manufacturer (slug, name) VALUES ($1, $2)
  ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name
  RETURNING id`;

const UPSERT_VEHICLE = `
  INSERT INTO vehicle (manufacturer_id, slug, name) VALUES ($1, $2, $3)
  ON CONFLICT (manufacturer_id, slug) DO UPDATE SET name = EXCLUDED.name
  RETURNING id`;

const UPSERT_GENERATION = `
  INSERT INTO generation (vehicle_id, slug, name) VALUES ($1, $2, $3)
  ON CONFLICT (vehicle_id, slug) DO UPDATE SET name = EXCLUDED.name
  RETURNING id`;

// manufacturer_id stays NULL: IVF does not declare who built the engine.
const UPSERT_ENGINE = `
  INSERT INTO engine (slug, code) VALUES ($1, $2)
  ON CONFLICT (slug) DO UPDATE SET code = EXCLUDED.code
  RETURNING id`;

const UPSERT_VERSION = `
  INSERT INTO vehicle_version
    (generation_id, engine_id, slug, name, title, history, year_start, year_end, ivf_version, cameras, animations)
  VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
  ON CONFLICT (slug) DO UPDATE SET
    generation_id = EXCLUDED.generation_id,
    engine_id     = EXCLUDED.engine_id,
    name          = EXCLUDED.name,
    title         = EXCLUDED.title,
    history       = EXCLUDED.history,
    year_start    = EXCLUDED.year_start,
    year_end      = EXCLUDED.year_end,
    ivf_version   = EXCLUDED.ivf_version,
    cameras       = EXCLUDED.cameras,
    animations    = EXCLUDED.animations
  RETURNING id`;

/** Dependents first. Component links, relations and symptoms go with component (cascade). */
const DELETE_CONTENT = [
  "DELETE FROM component WHERE vehicle_version_id = $1",
  "DELETE FROM mechanical_system WHERE vehicle_version_id = $1",
  "DELETE FROM spec WHERE vehicle_version_id = $1",
  "DELETE FROM asset WHERE vehicle_version_id = $1",
  "DELETE FROM reference WHERE vehicle_version_id = $1",
  "DELETE FROM license WHERE vehicle_version_id = $1",
] as const;

const INSERT_LICENSES = `
  INSERT INTO license (vehicle_version_id, position, slug, spdx, holder, attribution, url)
  SELECT $1::bigint, x.position, x.slug, x.spdx, x.holder, x.attribution, x.url
  FROM jsonb_to_recordset($2::jsonb) AS x (
    position integer, slug text, spdx text, holder text, attribution text, url text
  )`;

const INSERT_REFERENCES = `
  INSERT INTO reference
    (vehicle_version_id, position, slug, kind, title, author, publisher, year, url, accessed, locator)
  SELECT $1::bigint, x.position, x.slug, x.kind, x.title, x.author, x.publisher, x.year, x.url, x.accessed, x.locator
  FROM jsonb_to_recordset($2::jsonb) AS x (
    position integer, slug text, kind text, title text, author text, publisher text, year integer, url text,
    accessed date, locator text
  )`;

const INSERT_ASSETS = `
  INSERT INTO asset (vehicle_version_id, license_id, position, slug, path, sha256, bytes, demonstration, description)
  SELECT $1::bigint, l.id, x.position, x.slug, x.path, x.sha256, x.bytes, x.demonstration, x.description
  FROM jsonb_to_recordset($2::jsonb) AS x (
    position integer, slug text, license text, path text, sha256 text, bytes integer, demonstration boolean,
    description jsonb
  )
  JOIN license l ON l.vehicle_version_id = $1::bigint AND l.slug = x.license`;

const INSERT_SPECS = `
  INSERT INTO spec (vehicle_version_id, reference_id, position, key, label, value_text, value_number, unit, status)
  SELECT $1::bigint, r.id, x.position, x.key, x.label, x.value_text, x.value_number, x.unit, x.status
  FROM jsonb_to_recordset($2::jsonb) AS x (
    position integer, key text, label jsonb, value_text text, value_number numeric, unit text,
    source_ref text, status text
  )
  LEFT JOIN reference r ON r.vehicle_version_id = $1::bigint AND r.slug = x.source_ref`;

const INSERT_SYSTEMS = `
  INSERT INTO mechanical_system (vehicle_version_id, position, slug, kind, name, description)
  SELECT $1::bigint, x.position, x.slug, x.kind, x.name, x.description
  FROM jsonb_to_recordset($2::jsonb) AS x (position integer, slug text, kind text, name jsonb, description jsonb)`;

const INSERT_COMPONENTS = `
  INSERT INTO component
    (vehicle_version_id, mechanical_system_id, position, slug, name, function, description, node_name, status,
     explode_offset, interactions)
  SELECT $1::bigint, s.id, x.position, x.slug, x.name, x.function, x.description, x.node_name, x.status,
         x.explode_offset, x.interactions
  FROM jsonb_to_recordset($2::jsonb) AS x (
    position integer, slug text, system text, name jsonb, function jsonb, description jsonb, node_name text,
    status text, explode_offset jsonb, interactions jsonb
  )
  JOIN mechanical_system s ON s.vehicle_version_id = $1::bigint AND s.slug = x.system`;

const INSERT_COMPONENT_REFERENCES = `
  INSERT INTO component_reference (vehicle_version_id, component_id, reference_id, position)
  SELECT $1::bigint, c.id, r.id, x.position
  FROM jsonb_to_recordset($2::jsonb) AS x (component text, source_ref text, position integer)
  JOIN component c ON c.vehicle_version_id = $1::bigint AND c.slug = x.component
  JOIN reference r ON r.vehicle_version_id = $1::bigint AND r.slug = x.source_ref`;

const INSERT_RELATIONS = `
  INSERT INTO component_relation
    (vehicle_version_id, component_id, target_component_id, reference_id, position, type, description, status)
  SELECT $1::bigint, c.id, t.id, r.id, x.position, x.type, x.description, x.status
  FROM jsonb_to_recordset($2::jsonb) AS x (
    component text, target text, source_ref text, position integer, type text, description jsonb, status text
  )
  JOIN component c ON c.vehicle_version_id = $1::bigint AND c.slug = x.component
  JOIN component t ON t.vehicle_version_id = $1::bigint AND t.slug = x.target
  LEFT JOIN reference r ON r.vehicle_version_id = $1::bigint AND r.slug = x.source_ref`;

const INSERT_SYMPTOMS = `
  INSERT INTO failure_symptom (vehicle_version_id, component_id, reference_id, position, description, status)
  SELECT $1::bigint, c.id, r.id, x.position, x.description, x.status
  FROM jsonb_to_recordset($2::jsonb) AS x (
    component text, source_ref text, position integer, description jsonb, status text
  )
  JOIN component c ON c.vehicle_version_id = $1::bigint AND c.slug = x.component
  LEFT JOIN reference r ON r.vehicle_version_id = $1::bigint AND r.slug = x.source_ref`;

type Row = Record<string, unknown>;

/** Package lists as rows for the statements above, in insertion order. Absent values become NULL. */
function contentOf(manifest: IvfManifest): readonly (readonly [sql: string, rows: Row[]])[] {
  const { components } = manifest;
  return [
    [
      INSERT_LICENSES,
      manifest.licenses.map((l, position) => ({
        position,
        slug: l.id,
        spdx: l.spdx,
        holder: l.holder,
        attribution: l.attribution,
        url: l.url,
      })),
    ],
    [
      INSERT_REFERENCES,
      manifest.references.map((r, position) => ({
        position,
        slug: r.id,
        kind: r.kind,
        title: r.title,
        author: r.author,
        publisher: r.publisher,
        year: r.year,
        url: r.url,
        accessed: r.accessed,
        locator: r.locator,
      })),
    ],
    [
      INSERT_ASSETS,
      manifest.assets.map((a, position) => ({
        position,
        slug: a.id,
        license: a.license,
        path: a.path,
        sha256: a.sha256,
        bytes: a.bytes,
        demonstration: a.demonstration === true,
        description: a.description,
      })),
    ],
    [
      INSERT_SPECS,
      manifest.specs.map((s, position) => ({
        position,
        key: s.key,
        label: s.label,
        value_text: typeof s.value === "string" ? s.value : undefined,
        value_number: typeof s.value === "number" ? s.value : undefined,
        unit: s.unit,
        source_ref: s.sourceRef,
        status: s.status,
      })),
    ],
    [
      INSERT_SYSTEMS,
      manifest.systems.map((s, position) => ({
        position,
        slug: s.id,
        kind: s.kind,
        name: s.name,
        description: s.description,
      })),
    ],
    [
      INSERT_COMPONENTS,
      components.map((c, position) => ({
        position,
        slug: c.id,
        system: c.system,
        name: c.name,
        function: c.function,
        description: c.description,
        node_name: c.nodeName,
        status: c.status,
        explode_offset: c.explodeOffset,
        interactions: c.interactions,
      })),
    ],
    [
      INSERT_COMPONENT_REFERENCES,
      components.flatMap((c) =>
        (c.sourceRefs ?? []).map((source_ref, position) => ({ component: c.id, source_ref, position })),
      ),
    ],
    [
      INSERT_RELATIONS,
      components.flatMap((c) =>
        (c.relations ?? []).map((r, position) => ({
          component: c.id,
          target: r.target,
          source_ref: r.sourceRef,
          position,
          type: r.type,
          description: r.description,
          // Premise: anything not explicitly reviewed is unverified.
          status: r.status ?? "unverified",
        })),
      ),
    ],
    [
      INSERT_SYMPTOMS,
      components.flatMap((c) =>
        (c.failureSymptoms ?? []).map((s, position) => ({
          component: c.id,
          source_ref: s.sourceRef,
          position,
          description: s.description,
          status: s.status,
        })),
      ),
    ],
  ];
}

interface CatalogSlugs {
  manufacturer: string;
  vehicle: string;
  generation: string;
}

/** IVF names manufacturer, model and generation without ids; the catalog needs slugs. */
function catalogSlugs(manifest: IvfManifest): CatalogSlugs {
  const required = (slug: string, field: string): string => {
    if (slug === "") {
      throw new PackageImportError(`/vehicle/${field}`, "must contain at least one Latin letter or digit to form a slug");
    }
    return slug;
  };
  return {
    manufacturer: required(manufacturerSlug(manifest), "manufacturer"),
    vehicle: required(slugify(manifest.vehicle.model), "model"),
    generation: required(slugify(manifest.vehicle.generation), "generation"),
  };
}

/** Engine named by the package, or null when it does not declare one (nothing is guessed). */
function engineOf(manifest: IvfManifest): { slug: string; code: string } | null {
  const value = manifest.specs.find((s) => s.key === ENGINE_CODE_KEY)?.value;
  if (value === undefined) return null;
  const code = String(value);
  if (slugify(code) === "") return null;
  // Prefixed by the vehicle brand: equal codes of different brands are different engines.
  return { slug: slugify(`${manifest.vehicle.manufacturer} ${code}`), code };
}

async function returningId(db: Queryable, sql: string, values: unknown[]): Promise<unknown> {
  const { rows } = await db.query(sql, values);
  return (rows[0] as { id: unknown }).id;
}

/** jsonb parameter: pg would send a plain object correctly, but an explicit text is unambiguous. */
function json(value: unknown): string | null {
  return value === undefined ? null : JSON.stringify(value);
}

async function writePackage(db: Queryable, manifest: IvfManifest, slugs: CatalogSlugs): Promise<void> {
  const { vehicle } = manifest;
  const manufacturerId = await returningId(db, UPSERT_MANUFACTURER, [slugs.manufacturer, vehicle.manufacturer]);
  const vehicleId = await returningId(db, UPSERT_VEHICLE, [manufacturerId, slugs.vehicle, vehicle.model]);
  const generationId = await returningId(db, UPSERT_GENERATION, [vehicleId, slugs.generation, vehicle.generation]);
  const engine = engineOf(manifest);
  const engineId = engine ? await returningId(db, UPSERT_ENGINE, [engine.slug, engine.code]) : null;
  const versionId = await returningId(db, UPSERT_VERSION, [
    generationId,
    engineId,
    manifest.id,
    vehicle.version,
    json(manifest.name),
    json(manifest.history),
    vehicle.years.start,
    vehicle.years.end ?? null,
    manifest.ivfVersion,
    json(manifest.cameras),
    json(manifest.animations),
  ]);

  for (const sql of DELETE_CONTENT) await db.query(sql, [versionId]);
  for (const [sql, rows] of contentOf(manifest)) {
    if (rows.length > 0) await db.query(sql, [versionId, JSON.stringify(rows)]);
  }
}

/**
 * Imports one package. `manifest` must come from the IVF validator, which guarantees that
 * every cross-reference resolves. `client` must be ONE session (pg.Client or a checked-out
 * pool client, never a Pool) because it holds a transaction. On failure nothing of this
 * package is kept and the error is rethrown; the session stays usable for the next one.
 */
export async function importPackage(client: Queryable, manifest: IvfManifest): Promise<void> {
  const slugs = catalogSlugs(manifest);
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock($1)", [LOCK_KEY]);
    await writePackage(client, canonicalManifest(manifest), slugs);
    await client.query("COMMIT");
  } catch (error) {
    // The original error matters more than a rollback failure (e.g. a lost connection).
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  }
}
