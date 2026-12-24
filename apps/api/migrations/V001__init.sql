-- INITIAL AUTO catalog schema (PostgreSQL 14+).
--
-- Conventions
-- * The runner (src/db/migrate.ts) wraps this file in one transaction: no BEGIN/COMMIT here.
-- * Applied files are immutable (checksum verified). Change the schema with a new V00N__*.sql.
-- * One IVF package = one vehicle_version; its slug is the manifest id and the API vehicle slug.
-- * Every row that comes from a package carries vehicle_version_id. Composite foreign keys
--   (x_id, vehicle_version_id) make it impossible to point at a row of another package.
-- * ON DELETE CASCADE: package content disappears with its vehicle_version.
--   ON DELETE NO ACTION: a row still in use cannot be deleted. It is preferred to RESTRICT
--   because it is checked after the cascades of the same statement (so deleting a whole
--   package works) and always reports SQLSTATE 23503, while RESTRICT varies by server version.
-- * 3D files are never stored here: asset keeps only path, hash, size and license.

-- ---------------------------------------------------------------------------
-- Domains (rules shared by many columns; same rules as the IVF JSON Schema)
-- ---------------------------------------------------------------------------

-- Collation "C" gives the same byte order as the API cursors, so slug indexes serve pagination.
CREATE DOMAIN slug_text AS text COLLATE "C"
  CHECK (length(VALUE) <= 64 AND VALUE ~ '^[a-z0-9]+(-[a-z0-9]+)*$');

-- Text by locale, e.g. {"en": "Hood", "pt-BR": "Capô"}; English is mandatory (fallback).
CREATE DOMAIN localized_text AS jsonb
  CHECK (jsonb_typeof(VALUE) = 'object' AND VALUE ? 'en' AND jsonb_typeof(VALUE -> 'en') = 'string');

CREATE DOMAIN verification_status AS text
  CHECK (VALUE IN ('verified', 'unverified'));

-- ---------------------------------------------------------------------------
-- Shared catalog: manufacturer > vehicle (model) > generation > vehicle_version
-- ---------------------------------------------------------------------------

CREATE TABLE manufacturer (
  id   bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  slug slug_text NOT NULL UNIQUE,
  name text NOT NULL CHECK (name <> '')
);

CREATE TABLE vehicle (
  id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  manufacturer_id bigint NOT NULL REFERENCES manufacturer (id) ON DELETE NO ACTION,
  slug            slug_text NOT NULL,
  name            text NOT NULL CHECK (name <> ''),
  UNIQUE (manufacturer_id, slug)
);

CREATE TABLE generation (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  vehicle_id bigint NOT NULL REFERENCES vehicle (id) ON DELETE NO ACTION,
  slug       slug_text NOT NULL,
  name       text NOT NULL CHECK (name <> ''),
  UNIQUE (vehicle_id, slug)
);

-- Identity of an engine only. Its figures live in spec, with unit, source and status.
CREATE TABLE engine (
  id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  manufacturer_id bigint REFERENCES manufacturer (id) ON DELETE NO ACTION,
  slug            slug_text NOT NULL UNIQUE,
  code            text NOT NULL CHECK (code <> '')
);

CREATE TABLE vehicle_version (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  generation_id bigint NOT NULL REFERENCES generation (id) ON DELETE NO ACTION,
  engine_id     bigint REFERENCES engine (id) ON DELETE NO ACTION,
  slug          slug_text NOT NULL UNIQUE,
  name          text NOT NULL CHECK (name <> ''),
  title         localized_text,
  history       localized_text,
  year_start    integer NOT NULL CHECK (year_start BETWEEN 1885 AND 2100),
  year_end      integer CHECK (year_end BETWEEN 1885 AND 2100),
  CHECK (year_end >= year_start)
);

-- ---------------------------------------------------------------------------
-- Package content (scoped by vehicle_version)
-- UNIQUE (id, vehicle_version_id) only exists as the target of composite foreign keys.
-- ---------------------------------------------------------------------------

CREATE TABLE license (
  id                 bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  vehicle_version_id bigint NOT NULL REFERENCES vehicle_version (id) ON DELETE CASCADE,
  slug               slug_text NOT NULL,
  spdx               text NOT NULL CHECK (spdx IN ('MIT', 'CC0-1.0', 'CC-BY-4.0')),
  holder             text NOT NULL CHECK (holder <> ''),
  attribution        text,
  url                text CHECK (url ~ '^https://'),
  UNIQUE (vehicle_version_id, slug),
  UNIQUE (id, vehicle_version_id)
);

CREATE TABLE reference (
  id                 bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  vehicle_version_id bigint NOT NULL REFERENCES vehicle_version (id) ON DELETE CASCADE,
  slug               slug_text NOT NULL,
  kind               text NOT NULL CHECK (kind IN ('book', 'manual', 'article', 'website', 'other')),
  title              text NOT NULL CHECK (title <> ''),
  author             text,
  publisher          text,
  year               integer CHECK (year BETWEEN 1885 AND 2100),
  url                text CHECK (url ~ '^https://'),
  accessed           date,
  locator            text,
  UNIQUE (vehicle_version_id, slug),
  UNIQUE (id, vehicle_version_id)
);

CREATE TABLE asset (
  id                 bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  vehicle_version_id bigint NOT NULL REFERENCES vehicle_version (id) ON DELETE CASCADE,
  license_id         bigint NOT NULL,
  slug               slug_text NOT NULL,
  -- Relative .glb path inside the package, or procedural:<id>.
  path               text NOT NULL CHECK (
    length(path) <= 256
    AND path NOT LIKE '%..%'
    AND path ~ '^(procedural:[a-z0-9]+(-[a-z0-9]+)*|([A-Za-z0-9_-][A-Za-z0-9_.-]*/)*[A-Za-z0-9_-][A-Za-z0-9_.-]*\.glb)$'
  ),
  sha256             text CHECK (sha256 ~ '^[a-f0-9]{64}$'),
  bytes              integer CHECK (bytes BETWEEN 1 AND 26214400),
  demonstration      boolean NOT NULL DEFAULT false,
  description        localized_text,
  UNIQUE (vehicle_version_id, slug),
  FOREIGN KEY (license_id, vehicle_version_id) REFERENCES license (id, vehicle_version_id) ON DELETE NO ACTION,
  -- A real file must be verifiable; procedural geometry has no file.
  CHECK (path LIKE 'procedural:%' OR (sha256 IS NOT NULL AND bytes IS NOT NULL))
);

CREATE TABLE spec (
  id                 bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  vehicle_version_id bigint NOT NULL REFERENCES vehicle_version (id) ON DELETE CASCADE,
  reference_id       bigint,
  position           integer NOT NULL CHECK (position >= 0),
  key                text NOT NULL CHECK (key ~ '^[a-z][a-zA-Z0-9]*(\.[a-z][a-zA-Z0-9]*)*$'),
  label              localized_text,
  value_text         text,
  value_number       numeric,
  unit               text NOT NULL,
  status             verification_status NOT NULL DEFAULT 'unverified',
  UNIQUE (vehicle_version_id, key),
  FOREIGN KEY (reference_id, vehicle_version_id) REFERENCES reference (id, vehicle_version_id) ON DELETE NO ACTION,
  CHECK (num_nonnulls(value_text, value_number) = 1),
  -- Nothing is presented as verified without a cited source.
  CHECK (status <> 'verified' OR reference_id IS NOT NULL)
);

CREATE TABLE mechanical_system (
  id                 bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  vehicle_version_id bigint NOT NULL REFERENCES vehicle_version (id) ON DELETE CASCADE,
  position           integer NOT NULL CHECK (position >= 0),
  slug               slug_text NOT NULL,
  kind               text NOT NULL CHECK (kind IN (
    'body', 'chassis', 'engine', 'transmission', 'suspension', 'brakes', 'steering',
    'wheels', 'electrical', 'cooling', 'fuel', 'exhaust', 'interior'
  )),
  name               localized_text NOT NULL,
  description        localized_text,
  UNIQUE (vehicle_version_id, slug),
  UNIQUE (id, vehicle_version_id)
);

CREATE TABLE component (
  id                   bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  vehicle_version_id   bigint NOT NULL REFERENCES vehicle_version (id) ON DELETE CASCADE,
  mechanical_system_id bigint NOT NULL,
  slug                 slug_text NOT NULL,
  name                 localized_text NOT NULL,
  function             localized_text NOT NULL,
  description          localized_text NOT NULL,
  node_name            text NOT NULL CHECK (node_name <> ''),
  status               verification_status NOT NULL DEFAULT 'unverified',
  UNIQUE (vehicle_version_id, slug),
  UNIQUE (vehicle_version_id, node_name),
  UNIQUE (id, vehicle_version_id),
  FOREIGN KEY (mechanical_system_id, vehicle_version_id)
    REFERENCES mechanical_system (id, vehicle_version_id) ON DELETE NO ACTION
);

-- Sources cited by a component (N:N). "verified requires a source" spans two tables here,
-- so for components it is guaranteed by the IVF validator, not by a CHECK.
CREATE TABLE component_reference (
  vehicle_version_id bigint NOT NULL REFERENCES vehicle_version (id) ON DELETE CASCADE,
  component_id       bigint NOT NULL,
  reference_id       bigint NOT NULL,
  position           integer NOT NULL CHECK (position >= 0),
  PRIMARY KEY (component_id, reference_id),
  FOREIGN KEY (component_id, vehicle_version_id) REFERENCES component (id, vehicle_version_id) ON DELETE CASCADE,
  FOREIGN KEY (reference_id, vehicle_version_id) REFERENCES reference (id, vehicle_version_id) ON DELETE NO ACTION
);

CREATE TABLE component_relation (
  id                  bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  vehicle_version_id  bigint NOT NULL REFERENCES vehicle_version (id) ON DELETE CASCADE,
  component_id        bigint NOT NULL,
  target_component_id bigint NOT NULL,
  reference_id        bigint,
  position            integer NOT NULL CHECK (position >= 0),
  type                text NOT NULL CHECK (type IN (
    'drives', 'driven-by', 'connects-to', 'mounted-on', 'contains',
    'part-of', 'controls', 'feeds', 'cools', 'lubricates'
  )),
  description         localized_text,
  status              verification_status NOT NULL DEFAULT 'unverified',
  UNIQUE (component_id, position),
  FOREIGN KEY (component_id, vehicle_version_id) REFERENCES component (id, vehicle_version_id) ON DELETE CASCADE,
  FOREIGN KEY (target_component_id, vehicle_version_id) REFERENCES component (id, vehicle_version_id) ON DELETE CASCADE,
  FOREIGN KEY (reference_id, vehicle_version_id) REFERENCES reference (id, vehicle_version_id) ON DELETE NO ACTION,
  CHECK (component_id <> target_component_id),
  CHECK (status <> 'verified' OR reference_id IS NOT NULL)
);

CREATE TABLE failure_symptom (
  id                 bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  vehicle_version_id bigint NOT NULL REFERENCES vehicle_version (id) ON DELETE CASCADE,
  component_id       bigint NOT NULL,
  reference_id       bigint,
  position           integer NOT NULL CHECK (position >= 0),
  description        localized_text NOT NULL,
  status             verification_status NOT NULL DEFAULT 'unverified',
  UNIQUE (component_id, position),
  FOREIGN KEY (component_id, vehicle_version_id) REFERENCES component (id, vehicle_version_id) ON DELETE CASCADE,
  FOREIGN KEY (reference_id, vehicle_version_id) REFERENCES reference (id, vehicle_version_id) ON DELETE NO ACTION,
  CHECK (status <> 'verified' OR reference_id IS NOT NULL)
);

-- ---------------------------------------------------------------------------
-- Indexes
-- PostgreSQL does not index foreign keys. Slug lookups, and the foreign keys that lead a
-- UNIQUE or PRIMARY KEY above, are already covered; only the remaining ones are listed.
-- ---------------------------------------------------------------------------

-- Joins from manufacturer/generation down to versions (garage list and vehicle counts).
CREATE INDEX vehicle_version_generation_id_idx ON vehicle_version (generation_id);
-- Components of a system (component counts and the ?system= filter).
CREATE INDEX component_mechanical_system_id_idx ON component (mechanical_system_id);

-- Referential checks when an engine, manufacturer, license, reference or component is deleted.
CREATE INDEX engine_manufacturer_id_idx ON engine (manufacturer_id);
CREATE INDEX vehicle_version_engine_id_idx ON vehicle_version (engine_id);
CREATE INDEX asset_license_id_idx ON asset (license_id);
CREATE INDEX spec_reference_id_idx ON spec (reference_id);
CREATE INDEX component_reference_reference_id_idx ON component_reference (reference_id);
CREATE INDEX component_relation_target_component_id_idx ON component_relation (target_component_id);
CREATE INDEX component_relation_reference_id_idx ON component_relation (reference_id);
CREATE INDEX failure_symptom_reference_id_idx ON failure_symptom (reference_id);

-- Cascade when a whole package is removed or re-imported.
CREATE INDEX component_reference_vehicle_version_id_idx ON component_reference (vehicle_version_id);
CREATE INDEX component_relation_vehicle_version_id_idx ON component_relation (vehicle_version_id);
CREATE INDEX failure_symptom_vehicle_version_id_idx ON failure_symptom (vehicle_version_id);
