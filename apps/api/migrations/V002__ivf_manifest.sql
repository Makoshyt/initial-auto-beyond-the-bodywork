-- What GET /vehicles/:slug/ivf needs to rebuild the whole IVF manifest.
--
-- Cameras, animations, interactions and explode offsets are presentation data: they are only
-- read together with their owner and never filtered or joined, so they stay as validated jsonb.
-- Packages imported before this migration have ivf_version NULL and no manifest is served for
-- them (it would be incomplete) until db:seed runs again.

ALTER TABLE vehicle_version
  ADD COLUMN ivf_version text CHECK (ivf_version ~ '^[0-9]+\.[0-9]+$'),
  ADD COLUMN cameras     jsonb CHECK (jsonb_typeof(cameras) = 'array'),
  ADD COLUMN animations  jsonb CHECK (jsonb_typeof(animations) = 'array');

-- position keeps the manifest order (spec and mechanical_system already have it).
ALTER TABLE component
  ADD COLUMN position       integer NOT NULL DEFAULT 0 CHECK (position >= 0),
  ADD COLUMN explode_offset jsonb CHECK (jsonb_typeof(explode_offset) = 'array'),
  ADD COLUMN interactions   jsonb CHECK (jsonb_typeof(interactions) = 'array');

ALTER TABLE license   ADD COLUMN position integer NOT NULL DEFAULT 0 CHECK (position >= 0);
ALTER TABLE reference ADD COLUMN position integer NOT NULL DEFAULT 0 CHECK (position >= 0);
ALTER TABLE asset     ADD COLUMN position integer NOT NULL DEFAULT 0 CHECK (position >= 0);

-- GET /components/:id looks a component up without its vehicle; the UNIQUE index of V001
-- starts with vehicle_version_id and cannot serve it.
CREATE INDEX component_slug_idx ON component (slug);
