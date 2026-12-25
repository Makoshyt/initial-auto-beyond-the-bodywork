# INITIAL AUTO — Beyond the Bodywork

Open source automotive platform to explore vehicles in 3D, open components, disassemble
engines in an exploded view and understand how they work. Vehicles are described by the
open **INITIAL Vehicle Format (IVF)**.

> Status: in development (phase E5, catalog API). The first vehicle (AE86) uses **demonstrative
> procedural geometry**, not an exact replica. Technical data starts as `unverified`.

## Repository layout

Single `package.json` at the root (no npm workspaces); TypeScript project references per folder.

| Folder | Purpose |
| --- | --- |
| `apps/web` | React + Vite + Three.js frontend (3D explorer, landing, garage) |
| `apps/api` | Fastify REST catalog API (PostgreSQL) |
| `packages/ivf` | IVF specification, JSON Schema, validator and CLI |
| `packages/ivf-examples` | Example IVF packages (e.g. `ae86-demo`) |
| `docs` | Documentation (pt-BR, e.g. `docs/pt-BR/01-discovery.md`), IVF spec in English (`docs/ivf/SPEC.md`), API contract (`docs/api/openapi.json`), decisions (`docs/DECISOES.md`) |
| `tests` | Cross-cutting tests (repository structure, integration) |
| `tools` | Build tooling (e.g. `tools/brand/icons.ts`: brand mark geometry and PNG icon generator) |

## IVF schema

The full format specification (structure, versioning, security rules, annotated example and how to
add a vehicle via pull request) is [`docs/ivf/SPEC.md`](docs/ivf/SPEC.md).

The IVF 0.1 manifest contract is the JSON Schema (draft 2020-12) at
[`packages/ivf/schema/ivf-0.1.schema.json`](packages/ivf/schema/ivf-0.1.schema.json). It is
strictly declarative: no unknown properties, only relative `.glb` paths (with SHA-256) or
`procedural:<id>` assets, `https://` reference URLs, an allow-list of animation types and
licenses, and `verified` values must cite a source. Size limits live in `packages/ivf/src/limits.ts`.

The validator (`packages/ivf/src/validate.ts`) combines the schema (Ajv) with semantic checks
(unique ids, declared systems/references/licenses, relation and animation targets, asset paths
confined to the package, 256 KB manifest limit). Every error has a JSON Pointer `path`:

```ts
import { validateManifestText } from "./packages/ivf/src/index.js";

const result = validateManifestText(text); // { valid, errors: [{ path, message, kind }], manifest? }
```

Manifest TypeScript types are exported from `packages/ivf/src/types.ts`.

### Validation CLI

```bash
npm run ivf:validate -- packages/ivf-examples            # every *.ivf.json, recursively
npm run ivf:validate -- packages/ivf-examples/ae86-demo/vehicle.ivf.json
```

The CLI (`packages/ivf/src/cli.ts`, run with `tsx`) prints one line per manifest and one line per
error (`<json-pointer> [kind] message`), then `N valid, M invalid`. Exit codes: `0` all valid,
`1` any invalid manifest / missing path / no manifest found, `2` usage error. It only reads files:
it never executes package content, never follows symbolic links, checks the manifest size before
parsing, verifies `.glb` assets (size limit, declared `bytes` and `sha256`) without parsing them and
escapes terminal control characters coming from packages.

## Web app

`apps/web` is a React + Vite SPA styled with Tailwind CSS v4 (`@tailwindcss/vite`). The Vite
configuration lives at the root (`vite.config.ts`, `root: apps/web`, build output `dist/web`).
Routes (`apps/web/src/routes.tsx`) are code-split with `React.lazy`:

| Path | Page |
| --- | --- |
| `/` | Landing (static, no WebGL / three.js) |
| `/garage` | Virtual garage |
| `/garage/:vehicleId` | Vehicle technical sheet |
| `/explore/:vehicleId` | 3D explorer |
| `/about` | About the project |
| anything else | 404 page (also for invalid vehicle ids) |

```bash
npm run dev:web        # http://127.0.0.1:5173
npm run build          # outputs dist/web
npm run preview:web    # http://127.0.0.1:4173
```

### Languages (i18n)

The UI is available in English (default and fallback) and Brazilian Portuguese, using
i18next + react-i18next (`apps/web/src/i18n/index.ts`). UI strings live in
`apps/web/src/locales/en.json` and `apps/web/src/locales/pt-BR.json`; both files must keep the
same keys and placeholders (checked by `apps/web/src/i18n/i18n.test.tsx`).

- Detection: saved choice (`localStorage`, key `initial-auto.language`) → browser languages
  (`navigator.languages`) → English.
- The language selector in the header saves the choice locally (no cookies, no tracking) and
  updates the `<html lang>` attribute.
- To add a string, add the key to both locale files and use `t("your.key")` via `useTranslation()`.

## Scripts

```bash
npm test               # vitest run (no network needed)
npm run typecheck      # tsc -b (project references)
npm run build          # typecheck + vite build of apps/web
npm run dev:web        # Vite dev server for apps/web
npm run preview:web    # preview the production build
npm run dev:api        # API in watch mode (tsx)
npm run db:migrate     # apply pending SQL migrations (needs DATABASE_URL)
npm run db:seed        # validate and import IVF packages (needs DATABASE_URL, after db:migrate)
npm run api:openapi    # regenerate docs/api/openapi.json from the API routes
npm run ivf:validate -- <dir|file>   # IVF package validator CLI
```

Tests use Vitest projects defined in `vitest.config.ts`: `node` (`packages/**`, `apps/api/**`,
`tests/**`) and `web` (`apps/web/**`, jsdom + `@testing-library/jest-dom`). Run one project with
`npx vitest run --project web`. The Vitest cache lives in `/tmp/vitest`.

IVF acceptance tests live in `tests/ivf/` (`npx vitest run tests/ivf`): the `ae86-demo` example
must be valid, and a shared catalogue of invalid manifests (extra field, unknown relation target or
`sourceRef`, `../x.glb` asset path, `javascript:` URL, duplicate id, manifest above 256 KB) must be
rejected with the JSON Pointer of the error, both by the validator and by the CLI (exit codes 0/1/2).

Landing acceptance tests live in `apps/web/src/pages/landing.acceptance.test.tsx`: single `h1` and
CTA to `/garage`, the language selector switching texts, `<title>` and `<html lang>`, the skip link
as first focusable element, axe-core with no serious/critical violations (en and pt-BR), and
token contrast (≥ 4.5:1 for normal text) computed in code. axe's `color-contrast` rule is disabled
in jsdom (no layout), so contrast is checked on the tokens instead.

Explorer acceptance tests (no browser, no WebGL) live in
`apps/web/src/features/explorer/explorer.unit.test.ts` and
`apps/web/src/pages/ExploreRoute.canvas.test.tsx`. They check that store `reset` restores every
field, the exploded position (base at 0, base + offset at 1), that Brakes is hidden without brake
components, and that `disposeObject3D` disposes every resource of real Three.js objects. They also
check that the procedural model contains every manifest `nodeName`, and that the route shows an
error for an unknown id (React Three Fiber `Canvas` mocked).

Garage, technical sheet and fallback acceptance tests live in
`apps/web/src/pages/garage.acceptance.test.tsx`. They check four things:
- The garage lists only valid packages. The invalid fixture `pages/__fixtures__/broken-demo.ivf.json` is ignored, and the rejection is logged once with `console.error`.
- Every unverified spec shows its unit, a numbered source and the "Not verified" badge.
- The part panel lists the mechanical relations and navigates to the related part.
- Without WebGL (simulated at the browser API: `getContext` returns `null`), the explorer shows the fallback with every component and the educational panel.

They also run axe-core on `/garage`, `/garage/:id` and the fallback, in English and Portuguese.

Engine and data source acceptance tests (mocked `fetch`, no network):
- `apps/web/src/pages/engine.acceptance.test.tsx`: piston position at both dead centres and the 1-3-4-2 firing order of the example package (absolute tolerance 1e-9), the Engine mode hiding the body in the store, and the explorer page recovering from an API timeout.
- `apps/web/src/data/repositorySelection.test.tsx`: bundled packages without `VITE_API_URL`; with it, invalid responses are rejected and slow ones end in a timeout error.

PostgreSQL integration tests run only when `TEST_DATABASE_URL` or `DATABASE_URL` is set in the
environment; otherwise they are skipped and a warning is printed. They work in temporary schemas
that are dropped at the end, so the role needs the `CREATE` privilege on the database.

API tests: `apps/api/src/services.test.ts` checks the services with fake repositories, and
`apps/api/src/api.integration.test.ts` runs the migrations and the seed on PostgreSQL and checks
every catalog endpoint, 404/400 as `problem+json`, SQL injection attempts and the CORS headers.

## Catalog API (`apps/api`)

Fastify REST API organized by domain. Each module in `apps/api/src/modules/<domain>/` has
`routes.ts` (HTTP + JSON Schema validation), `service.ts` (rules, 404s), `repository.ts`
(PostgreSQL with parameterized queries + an in-memory implementation over validated IVF
packages) and `dto.ts` (public types, response schemas, mappers).

| Endpoint (prefix `/api/v1`) | Description |
|---|---|
| `GET /manufacturers?limit&cursor` | Manufacturers (cursor pagination by slug) |
| `GET /manufacturers/:slug` | One manufacturer |
| `GET /vehicles?limit&cursor&manufacturer` | Vehicles with garage key specs |
| `GET /vehicles/:slug` | Vehicle, technical sheet (unit, source, status), systems and references |
| `GET /vehicles/:slug/ivf` | IVF manifest rebuilt from the catalog |
| `GET /vehicles/:slug/components?limit&cursor&system` | Components of a vehicle |
| `GET /vehicles/:slug/components/:componentId` | Component with relations, failure symptoms and references |
| `GET /components/:id?vehicle` | Same component, found without its vehicle (the answer names it) |
| `GET /vehicles/:slug/references` | References cited by the package |

`GET /health` (no prefix) returns `200 {"status":"ok"}`, or `503` when the database does not answer
within 2 seconds.

Component ids are unique per vehicle only: `GET /components/:id` returns `409` when several
vehicles share the id and `vehicle` is not given. The manifest of `/ivf` means the same as the
imported one, in canonical form: empty optional lists and `demonstration: false` are omitted, and a
relation without status is written as `unverified`. Packages imported before migration `V002` answer
`404` there until `npm run db:seed` runs again.

`limit` defaults to 20 (max 50). Invalid parameters (or unknown ones) return `400`, missing
resources `404`, too many requests `429` (with `Retry-After`), unexpected failures a generic `500`
without internal details; all errors are RFC 9457 `application/problem+json`.

Responses have security headers (`@fastify/helmet`; the CSP is `default-src 'none'`, relaxed to
same-origin files on `/api/docs` only), except that
malformed URLs, refused before routing, only get `X-Content-Type-Options`. CORS only answers the exact origins of `CORS_ORIGINS`, without credentials. The rate limit is counted in
memory per socket address: counters are not shared between processes, and `X-Forwarded-For` is
ignored, so behind a reverse proxy all clients share one counter.

Configuration comes only from environment variables (validated in `config.ts`; values are
never echoed in errors):

| Variable | Default | Notes |
|---|---|---|
| `DATABASE_URL` | — (required) | `postgres://` or `postgresql://` |
| `CORS_ORIGINS` | `http://localhost:5173` | comma-separated exact origins; `*` is rejected; empty disables CORS |
| `PORT` | `3000` | |
| `HOST` | `127.0.0.1` | use `0.0.0.0` inside containers |
| `LOG_LEVEL` | `info` | `fatal`…`trace`, `silent` |
| `RATE_LIMIT_MAX` | `100` | requests per minute per IP, integer 1–1000000 |
| `API_DOCS_ENABLED` | `true` | `false` removes `/api/docs` (page and document) |

```bash
DATABASE_URL=postgresql:///initial_auto?host=/var/run/postgresql npm run dev:api
```

Logs are structured JSON (pino) with only method, path (no query string), status and timing:
no headers, cookies, client IPs or connection data. Tests build the app with
`buildApp(config, { repositories: createMemoryRepositories([manifest]) })` and `app.inject()`,
without database or network.

### OpenAPI

The OpenAPI 3.1 document is generated by `@fastify/swagger` from the route schemas, the same ones
that validate requests and serialize responses. With the API running, Swagger UI is at
`http://127.0.0.1:3000/api/docs` and the raw document at `/api/docs/json` and `/api/docs/yaml`.
These requests, including the page's static files, count towards the rate limit.

The committed copy is [`docs/api/openapi.json`](docs/api/openapi.json). After changing a route or a
DTO schema, run `npm run api:openapi` (no database needed) and commit the result: `npm test` fails
when the file is out of date. A schema gets a name in `components/schemas` by being listed in
`NAMED_SCHEMAS` (`apps/api/src/openapi/document.ts`). Tests: `apps/api/src/openapi/openapi.test.ts`.

### Database migrations

The schema lives in `apps/api/migrations/V<number>__<description>.sql` (Flyway naming) and is
applied by `apps/api/src/db/migrate.ts`:

```bash
DATABASE_URL=postgresql:///initial_auto?host=/var/run/postgresql npm run db:migrate
```

- Each file runs in its own transaction and is recorded in `schema_migrations` with its SHA-256.
  A failing file is rolled back completely; running again applies only what is pending.
- Never edit an applied file: the checksum is verified on every run. Add a new version instead.
- Files must not contain `BEGIN`/`COMMIT`. Concurrent runs are serialized by an advisory lock.

`manufacturer` → `vehicle` (model) → `generation` → `vehicle_version` is the catalog; one IVF package
is one `vehicle_version`, which owns its specs, systems, components, assets, licenses and references.
The database never stores 3D files, only their path, hash, size and license.

The ER diagram, the reason for each index and request/response examples are in
[`docs/pt-BR/05-banco-e-api.md`](docs/pt-BR/05-banco-e-api.md) (Portuguese). Update it together with
a migration, route or DTO: `apps/api/src/docs.test.ts` compares it with the migrations, the OpenAPI
document and the real answers of the API.

### Importing IVF packages (seed)

```bash
export DATABASE_URL=postgresql:///initial_auto?host=/var/run/postgresql
npm run db:migrate
npm run db:seed                              # every package of packages/ivf-examples
npm run db:seed -- path/to/package [...]     # other directories or *.ivf.json files
```

- Each package is validated by `packages/ivf` (schema, semantics, `.glb` size and SHA-256) before
  the database is touched, then written in its own transaction with parameterized queries only.
- A package that is invalid, or that the database refuses, is reported and rolled back alone: the
  others are still imported and its previously imported version stays as it was.
- Running it again is safe. The version is matched by the manifest `id` and its content is replaced,
  so items removed from the manifest are also removed from the database.
- Packages deleted from disk are not deleted from the database.
- Exit codes: `0` everything imported, `1` any failure, `2` unknown option.

## Design system

Design tokens (palette, fluid type scale, 12-column editorial grid, spacing, motion, visible focus)
live in `apps/web/src/styles.css` (Tailwind CSS v4 `@theme`) and are mirrored in
`apps/web/src/design/tokens.ts`. Fonts are self-hosted (Archivo Variable with width axis,
JetBrains Mono) with `font-display: swap`. Contrast pairs are computed with the WCAG formula and
documented in [`docs/pt-BR/03-design-system.md`](docs/pt-BR/03-design-system.md).

### Base components

Accessible, flat components (no shadows, gradients or glassmorphism) in
`apps/web/src/components/ui` (exported from `index.ts`):

| Component | Purpose |
| --- | --- |
| `Button` / `buttonClasses` | Primary (filled), outline (line) and icon buttons; icon buttons require a `label` |
| `NavigationLink` | Router link with `aria-current="page"` plus underline for the active page |
| `Header` | Skip link (first focusable element), logotype home link, main navigation |
| `Footer` | Credits and licenses summary (mirrors `CREDITS.md`) and the demonstration-geometry notice |
| `SpecList` / `SpecRow` | Specification row: label, value, unit, status and source; never "verified" without a source |
| `StatusBadge` | Text badge "Not verified" / "Verified" (not color-only) |
| `SectionHeading` | Editorial heading (h2–h4) with optional eyebrow and description |

Tests (`ui.test.tsx`) cover behavior, axe-core (no serious/critical violations) and the
no-shadow/no-gradient rule.

### Brand assets

Original logotype and icons (MIT, registered in [`CREDITS.md`](CREDITS.md)), in `apps/web/public`:

| File | Use |
| --- | --- |
| `logo.svg` | Wordmark "INITIAL AUTO" + red track lines, for dark backgrounds |
| `logo-mono.svg` | Same wordmark in one color (`currentColor`; black as `<img>`) |
| `favicon.svg` | "IA" monogram + track lines on a carbon tile |
| `manifest.webmanifest` | Web app manifest (name, colors, icons) |

The PNG icons (`apple-touch-icon.png` 180 px, `icon-192.png`, `icon-512.png`) are not stored in
the repository: the Vite plugin in `tools/brand/icons.ts` rasterizes them from the same geometry as
`favicon.svg` (pure Node.js, no dependencies), serves them in `npm run dev:web` and writes them to
`dist/web` in `npm run build`.

### Hero illustration

The landing hero is original vector line art of the demonstration vehicle (side silhouette with
technical lines, no numeric dimensions), drawn as an inline SVG in
`apps/web/src/components/hero/HeroIllustration.tsx`: no image request, no WebGL, fixed
1200 × 480 intrinsic size (zero layout shift), localized accessible name and a visible
"demonstration illustration" caption. Registered in [`CREDITS.md`](CREDITS.md); photographs are
only added once their license is verified.

### Landing page

`apps/web/src/pages/LandingPage.tsx` (route `/`) has an editorial hero ("Beyond the Bodywork",
"Enter the garage" CTA and the hero illustration), an "Inside the machine" section with
qualitative highlights (no numbers or metrics), an open format / open source section with an
excerpt of the `ae86-demo` manifest, and the shared footer with credits. Micro-interactions
animate only `transform` and are all behind Tailwind's `motion-safe:` variant, so
`prefers-reduced-motion` disables them; the hero text is never animated. `tests/landing-page.test.ts`
walks the landing's import graph and fails if it reaches `three`, `@react-three/*`, the viewer or
any dynamic import.

### Explorer state

`apps/web/src/features/explorer/store.ts` is a zustand store with no Three.js dependency: current
mode, selected component, isolated components, body visibility, opening factor (0..1) per
component (hood, doors), explode factor (0..1), current camera preset and `reset()`, which
restores the whole initial state. Inputs are sanitized (unknown modes ignored, factors clamped to
0..1). `createExplorerStore()` creates independent stores for tests; `useExplorerStore` is the
app-wide hook. Tests: `apps/web/src/features/explorer/store.test.ts`.

### Package capabilities

`apps/web/src/features/explorer/capabilities.ts` exports the pure function
`getCapabilities(manifest)`, which derives what an IVF package supports so the UI shows only that:
modes `exterior`/`engine`/`transmission`/`suspension`/`brakes` (a component exists in a system of
that kind), `exploded` (a non-zero explode offset), `openHood`/`openDoors` (an `open` interaction
with a valid hinge on a `hood`/`bonnet` or `door` component id), `hideBody` (a body-system
component with a `hide` interaction) and `animations` (known type, all targets declared). The
`ae86-demo` package yields the modes Exterior, Engine and Exploded View.
Tests: `apps/web/src/features/explorer/capabilities.test.ts`.

### Procedural demonstration geometry

`apps/web/src/features/explorer/procedural/ae86Demo.ts` builds the `procedural:ae86-demo` asset
in Three.js: a stylised low-poly body (chamfered blocks), a hood and doors hinged on the pivots
declared in the manifest, four wheels and an inline-4 twin-cam engine (block, head, valve cover,
pistons, rods, crankshaft, camshafts, intake and exhaust manifolds). It is **demonstration
geometry, not an exact replica**. Each node is named after the component `nodeName`. Identical
parts share geometry, static body pieces are merged per material, and `dispose()` releases
everything. Axes follow glTF (+Y up, +Z front, +X left), as stated in the IVF spec.
Tests: `apps/web/src/features/explorer/procedural/ae86Demo.test.ts`.

### 3D viewer

`apps/web/src/features/explorer/viewer/` holds the React Three Fiber viewer. `LazyViewer.tsx` is
the entry point: it has no static import of three.js, R3F or drei and loads `Viewer.tsx` with
`React.lazy`, so the 3D code is a separate chunk fetched only when the viewer is rendered.
`Viewer` renders a `<Canvas frameloop="demand">` (frames only when something changes) with an
adaptive DPR in [1, 2] driven by drei's `PerformanceMonitor`. It also shows the "demonstration
geometry" notice as a DOM overlay that is always visible. `Scene.tsx` sets up sober studio
lighting with a **local procedural environment** (drei `Environment` + `Lightformer`s, rendered
once, no remote HDR), a neutral floor and the package model. Only `procedural:<known id>` assets
are built; other paths render nothing. The model is disposed on unmount. The scene also uses
`OrbitControls` with zoom limits from the active camera preset, a polar-angle limit that keeps the
camera above the floor, and no pan. Camera presets come from the manifest `cameras` and follow the
store's `cameraId`/`mode`. Changing preset orbits smoothly around the target (900 ms,
ease-in-out); the change is instant under `prefers-reduced-motion`. All rules (preset validation,
limits, transitions, DPR) are pure functions in `camera.ts` and `quality.ts`, tested in jsdom
without WebGL. `Viewer.test.tsx` replaces Canvas/drei with DOM stand-ins. Tests:
`apps/web/src/features/explorer/viewer/*.test.ts(x)`.

### Selection, highlight and isolation

Pass the manifest `systems` and `components` to `Viewer` to enable selection. A click or tap
(pointer travel ≤ 6 px, so orbiting never selects) raycasts the model. The hit mesh is mapped to
its IVF component through the `nodeName`, skipping hidden parts and parts dimmed by isolation.
Only components that declare `select` can be picked. The selected part gets a subtle
performance-red emissive. Hover feedback exists only on fine-pointer devices
(`(hover: hover) and (pointer: fine)`). Isolation dims the other parts (or hides them with
`isolationStyle="hide"`), and hiding the body hides the body components that declare `hide`. Esc
clears the selection. Shared materials are never mutated: `viewer/highlight.ts` swaps in cached
material variants and restores and disposes them on unmount.
`features/explorer/ComponentList.tsx` is a keyboard-accessible list outside the canvas
(`aria-pressed` toggles grouped by system, plus "Isolate" for components declaring `isolate`).
It shares the explorer store with the canvas, so it also works without WebGL. Rules live in
`features/explorer/selection.ts` (pure). Tests: `selection.test.ts`, `ComponentList.test.tsx`,
`viewer/highlight.test.ts`, `viewer/Viewer.test.tsx`.

### Exploded view, body and openings

`features/explorer/articulation.ts` (pure) computes the poses. `computeExplodedPosition(base,
offset, factor)` returns `base + offset × factor` with the factor clamped to 0..1, and openings
rotate a node about the IVF `open` hinge (`pivot`, `axis`, `angleDeg × factor`). The hinge is
applied first and the explode offset second. `viewer/articulator.ts` captures each moving node's
rest transform once and recomputes every pose from it, so factor 0 (and unmount) restores the
original transform exactly. The explode factor follows the slider immediately; only a mode change
animates it (about 0.9 s). Openings animate for about 0.6 s. Both are instant under
`prefers-reduced-motion`.
`features/explorer/ArticulationControls.tsx` provides a labelled range slider (0..1) plus
"Hide body", "Open hood" and "Open doors" toggles, each shown only when the package declares it.
"Restore" returns to the view the package opens with. Tests: `articulation.test.ts`,
`ArticulationControls.test.tsx`, `viewer/articulator.test.ts`.

### Exploration modes

`features/explorer/modes.ts` (pure) defines what each mode shows when it is entered:

| Mode | View |
| --- | --- |
| Exterior | The assembled car: body visible, everything closed, no selection or isolation. |
| Engine, Transmission, Suspension, Brakes | The body is hidden (if the package allows it) and parts of other systems are dimmed. |
| Exploded view | Fully exploded, with the slider and the component list next to it. The body is hidden when other parts explode too. |

The viewer moves to the camera the package declares for the mode, or to its first camera when there
is none. The component list puts the systems of the mode first. The user can then change
anything: "Hide body" brings the body back, isolating a part replaces the dimming, and a part
selected from the list is never dimmed by the mode. Transmission, Suspension and Brakes need no
extra code: they appear as soon as a package declares components in a system of that kind. Tests:
`modes.test.ts`, `viewer/Scene.engine.test.tsx`, `viewer/Viewer.test.tsx`,
`pages/ExplorePage.test.tsx`.

### Engine kinematics

`features/explorer/engineKinematics.ts` (pure, no Three.js) computes the four-stroke cycle from
the crank angle: piston position `x(θ) = r·cosθ + √(l² − r²·sin²θ)`, rod angle, stroke of each
cylinder over 720° following the firing order (1-3-4-2 in the demo package) and normalised valve
lift. `getEngineParams(manifest)` reads the `four-stroke-cycle` animation and
`getEngineState(theta, params)` returns the whole mechanism. This is **educational, not a
physical simulation**: the dimensions are demonstrative proportions and the cam is a simplified
sine curve without valve overlap. Tests: `engineKinematics.test.ts` (absolute tolerance 1e-9).

### Engine animation

In **Engine** mode, a package with a playable `four-stroke-cycle` animation moves its pistons,
connecting rods, crankshaft and camshafts. The viewer shows *Educational animation — not a physical
simulation* over the canvas for as long as the animation is active.
`features/explorer/EngineAnimationControls.tsx` offers play/pause, speed (0.25x, 0.5x, 0.75x, 1x;
0.5x by default), previous/next step (45° of crankshaft), the current stroke of each cylinder and
**Highlight moving parts**, which isolates them so the block, head and body become translucent. The
cycle starts by itself, or paused under `prefers-reduced-motion`. Leaving the mode stops it and puts
every part back at rest.
`features/explorer/engineAnimation.ts` (no Three.js) finds the moving parts, computes their motion
from rest and holds the playback store. `viewer/articulator.ts` combines that motion with the
exploded view. The canvas requests frames only while the engine plays; a step draws a single frame.
The demonstration geometry has no valve nodes, so valves are not drawn. Tests:
`engineAnimation.test.ts`, `EngineAnimationControls.test.tsx`, `viewer/Scene.engine.test.tsx`,
`viewer/Viewer.test.tsx`.

### Resource disposal and WebGL context loss

`viewer/dispose.ts` exports `disposeObject3D(root)`, which walks an object tree and disposes
every geometry, material and texture exactly once. Textures are found in material maps, in
`ShaderMaterial` uniforms and in a scene's `background`/`environment`. When the viewer unmounts,
`SceneResourceDisposer` snapshots the whole R3F scene (floor, environment map, model) and
releases it. Disposal is deferred and cancelled on StrictMode's simulated remount.
`viewer/contextLoss.ts` listens for `webglcontextlost` and `webglcontextrestored`. On loss, the
viewer shows an alert with a **Reload viewer** button, which remounts the canvas with a fresh
renderer. If the browser restores the context, the alert disappears and the scene redraws.
Tests: `viewer/dispose.test.ts`, `viewer/contextLoss.test.ts`, `viewer/Scene.test.tsx`,
`viewer/Viewer.test.tsx`.

### Explorer page (`/explore/:vehicleId`)

`pages/ExplorePage.tsx` loads the vehicle package through `features/explorer/useVehiclePackage.ts`,
which reads the active vehicle repository (see below): bundled packages open at once, and API ones
have loading and error states. Every manifest is validated with
the IVF validator (JSON Schema + semantic checks), and its id must match the URL. The page then
shows the viewer at full height, a minimal mode toolbar (`ModeToolbar.tsx`, listing only the modes
the package supports), and a side panel with the view controls and the component list. The label
*Demonstration geometry — not an exact replica* is always visible. Without WebGL
(`features/explorer/webgl.ts`), after a context loss, or in Lite mode, the 3D chunk is not loaded
and the page shows the fallback described below. Unknown vehicles and invalid packages get a friendly, translated message; malformed ids
render the 404 page. Tests: `pages/ExplorePage.test.tsx`, `features/explorer/vehiclePackages.test.ts`.

### Part panel

`features/part/PartPanel.tsx` opens when a component is selected (3D view, component list or a
relation link). It is a non-modal dialog that shows name, function, description, mechanical relations
and possible failure symptoms. Each item shows its cited reference (`[n] Title`, with the same numbering
as the technical sheet) and its verification status. Anything without a resolvable source is
shown as *Not verified*. A relation whose target is selectable is a button that selects the related
part. Focus moves to the panel title when the panel opens and returns to the previous element when it
closes. Esc closes the panel. On desktop it is a side panel over the viewer, never wider than 35% of the
viewport. On mobile it is a bottom sheet: drag the handle (or press it, or use ↑/↓) to switch between
half and full height, or drag it down to close. Pure logic: `features/part/partDetails.ts` and
`features/part/bottomSheet.ts`. Tests: `features/part/*.test.ts(x)`.

### Explorer without WebGL (fallback and Lite mode)

The explorer route renders `features/explorer/ExplorerFallback.tsx` instead of the 3D viewer
in three cases. The order is decided by `chooseExplorerView` in `features/explorer/renderMode.ts`:
1. **No WebGL support** (`detectWebGL()` in `features/explorer/webgl.ts`).
2. **WebGL context lost**: the viewer is unmounted and its resources are disposed. A
   **Try the 3D view again** button remounts it.
3. **Lite mode**: a toggle in the side panel, shown only when WebGL is available. The choice
   is stored in `localStorage` (`initial-auto.liteMode`), and nothing else is persisted.

The fallback contains a status message that explains the reason, the static vector
illustration of the demonstration vehicle, and every component grouped by system. Selecting
a component opens the same part panel as in 3D. When the page starts in the fallback (no WebGL
or Lite mode), three.js is never downloaded.
Tests: `features/explorer/webgl.test.ts`, `renderMode.test.ts`, `ExplorerFallback.test.tsx`
(including axe-core) and `pages/ExplorePage.test.tsx`.

### Vehicle data source (`apps/web/src/data`)

Pages read vehicles through the `VehicleRepository` interface (`data/vehicleRepository.ts`):
`listVehicles()` returns light summaries for the garage, and `getVehicle(id)` returns the full
validated manifest, or *not-found* / *invalid* with the validation errors. There are two
implementations, chosen by the build-time variable `VITE_API_URL` (`data/createVehicleRepository.ts`):

| `VITE_API_URL` | Source |
|---|---|
| not set (default) | IVF packages bundled with the app; `dist/web` works as a static site, without the API |
| `http(s)://host[/base]` | Catalog API (`/api/v1` is added when missing) |
| anything else | Bundled packages, with an error on the console |

```bash
# API and frontend together; the API must allow the exact origin of the dev server
CORS_ORIGINS=http://127.0.0.1:5173 npm run dev:api
VITE_API_URL=http://127.0.0.1:3000 npm run dev:web
```

The value is public, because it ends up in the JavaScript bundle: never put credentials in it.

`HttpVehicleRepository` (`data/httpVehicleRepository.ts`) validates every answer with the IVF
validator, aborts requests after 8 seconds, and keeps results in memory until the page is reloaded.
When a configured API fails, the pages show an error with a *Try again* button. They do not switch
to the bundled packages, which could differ from the catalog.

`StaticIvfRepository` (`data/staticIvfRepository.ts`) finds every
`packages/ivf-examples/<id>/vehicle.ivf.json` with `import.meta.glob`. It validates each manifest
once with the IVF validator, requires the manifest id to match its directory, and leaves invalid
packages out of the list. Garage summaries copy specs straight from the manifest, keeping unit,
source and status. A column the package does not declare (for example power) stays empty and is
never filled in. Components get the repository from `useVehicleRepository()`
(`data/VehicleRepositoryContext.tsx`), and `VehicleRepositoryProvider` replaces it. Tests:
`data/staticIvfRepository.test.ts`, `data/httpVehicleRepository.test.ts`,
`data/VehicleRepositoryContext.test.tsx` and `pages/ExplorePage.http.test.tsx`.

### Virtual garage (`/garage`)

The garage is an editorial, numbered index, not a grid of marketplace cards. Each row shows the
localized vehicle name, which links to `/garage/:vehicleId`, plus manufacturer, generation, engine
(declared value with its verification status) and production years. A demonstration notice
appears when the package's geometry is flagged as demonstrative. Only vehicles with a valid IVF
package are listed, so roadmap vehicles never appear. A field the package does not declare is shown
as *Not declared*. Loading, empty and error states are handled, and the error state has a
*Try again* button. Tests: `pages/GaragePage.test.tsx` (includes axe-core checks in en and pt-BR)
and `features/garage/garageIndex.test.ts`.

### Vehicle page and technical sheet (`/garage/:vehicleId`)

The vehicle page shows the localized name, a visible demonstration notice and the identity fields
(manufacturer, model, generation, version, years). It then has five sections:

- **History:** always flagged *Not verified*, because IVF 0.1 has no source field for it. It links
  to the reference list.
- **Specifications:** shown as `SpecRow` items with value, unit, numbered source (`[n] title`) and
  status badge. Unverified badges are buttons with an accessible tooltip (`StatusTooltip`) that
  explains the status. A value is never shown as verified without a cited source.
- **How it works:** engine concepts and component functions (see below).
- **References:** numbered in manifest order.
- **Credits and licenses:** one entry per asset, with SPDX license, holder, attribution and path.

An *Explore in 3D* call to action opens `/explore/:vehicleId`. Unknown vehicles, invalid packages,
loading and repository errors each have their own state. The view model is built by a pure
function (`features/vehicle/technicalSheet.ts`). Tests: `pages/VehiclePage.test.tsx` (includes
axe-core checks in en and pt-BR and with the tooltip open) and
`features/vehicle/technicalSheet.test.ts`.

### Educational content ("How it works")

`features/education/HowItWorksSection.tsx` appears on the vehicle page and in the explorer side panel,
with or without WebGL. It explains the four-stroke Otto cycle, the 16-valve DOHC layout and what each
engine component does, in English and Brazilian Portuguese. Every topic and component shows its
verification status and its sources, numbered as in the manifest reference list.

- The general concepts are in `features/education/engineContent.ts` and cite references by manifest
  id. A topic is shown only when the package declares what it explains: a `four-stroke-cycle`
  animation, or DOHC with four cylinders and four valves per cylinder.
- The function of each component comes from the package. Components with the same text, status and
  sources, such as the four pistons, share one entry.
- All of this content is currently *Not verified*. Change a status to `verified` only after a person
  has checked the text, in both languages, against the cited source.

Tests: `features/education/*.test.ts(x)`.

## License

Code: [MIT](LICENSE). 3D assets and data carry their own licenses (documented per package).
Only CC0 1.0 and CC BY 4.0 assets (or the project's own procedural geometry) are accepted; NC/ND
licenses and game rips are rejected. See the 3D model and license policy in
[`docs/pt-BR/02-modelos-3d-e-licencas.md`](docs/pt-BR/02-modelos-3d-e-licencas.md).
The MVP vehicle uses *Demonstration geometry — not an exact replica*.
