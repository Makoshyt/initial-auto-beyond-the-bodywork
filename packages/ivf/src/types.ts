/**
 * TypeScript types of the IVF 0.1 manifest.
 * They mirror `packages/ivf/schema/ivf-0.1.schema.json`; the schema is the contract,
 * these types are only a typed view of a manifest that already passed validation.
 */

/** Lowercase identifier: letters, digits and single hyphens. */
export type IvfSlug = string;

/** Locale code such as `en` or `pt-BR`. */
export type IvfLocale = string;

/** Localized text by locale; English (`en`) is mandatory and is the fallback. */
export type IvfLocalizedText = { en: string } & Record<IvfLocale, string>;

export type IvfStatus = "verified" | "unverified";

export type IvfVec3 = [number, number, number];

export type IvfAxis = "x" | "y" | "z";

export interface IvfVehicle {
  manufacturer: string;
  model: string;
  generation: string;
  version: string;
  years: { start: number; end?: number };
}

export interface IvfSpec {
  key: string;
  label?: IvfLocalizedText;
  value: number | string;
  /** Unit symbol; empty string for dimensionless values. */
  unit: string;
  sourceRef?: IvfSlug;
  status: IvfStatus;
}

export type IvfSystemKind =
  | "body"
  | "chassis"
  | "engine"
  | "transmission"
  | "suspension"
  | "brakes"
  | "steering"
  | "wheels"
  | "electrical"
  | "cooling"
  | "fuel"
  | "exhaust"
  | "interior";

export interface IvfSystem {
  id: IvfSlug;
  kind: IvfSystemKind;
  name: IvfLocalizedText;
  description?: IvfLocalizedText;
}

export type IvfRelationType =
  | "drives"
  | "driven-by"
  | "connects-to"
  | "mounted-on"
  | "contains"
  | "part-of"
  | "controls"
  | "feeds"
  | "cools"
  | "lubricates";

export interface IvfRelation {
  type: IvfRelationType;
  /** Id of another component of the same manifest. */
  target: IvfSlug;
  description?: IvfLocalizedText;
  sourceRef?: IvfSlug;
  status?: IvfStatus;
}

export interface IvfFailureSymptom {
  description: IvfLocalizedText;
  sourceRef?: IvfSlug;
  status: IvfStatus;
}

export interface IvfHinge {
  pivot: IvfVec3;
  axis: IvfAxis;
  angleDeg: number;
}

export type IvfInteractionType = "select" | "isolate" | "hide" | "open";

export interface IvfInteraction {
  type: IvfInteractionType;
  /** Required when `type` is `open`. */
  hinge?: IvfHinge;
}

export interface IvfComponent {
  id: IvfSlug;
  /** Id of a declared system. */
  system: IvfSlug;
  name: IvfLocalizedText;
  function: IvfLocalizedText;
  description: IvfLocalizedText;
  status: IvfStatus;
  sourceRefs?: IvfSlug[];
  relations?: IvfRelation[];
  failureSymptoms?: IvfFailureSymptom[];
  /** Node name in the glTF (or procedural) scene. */
  nodeName: string;
  explodeOffset?: IvfVec3;
  interactions?: IvfInteraction[];
}

export type IvfCameraMode = "exterior" | "engine" | "exploded" | "transmission" | "suspension" | "brakes";

export interface IvfCamera {
  id: IvfSlug;
  label: IvfLocalizedText;
  mode?: IvfCameraMode;
  position: IvfVec3;
  target: IvfVec3;
  fov?: number;
  minDistance?: number;
  maxDistance?: number;
}

export type IvfAnimationType = "four-stroke-cycle" | "crank-rotation" | "hinge";

export interface IvfAnimationParams {
  cylinders?: number;
  firingOrder?: number[];
  /** Educational proportion in scene units, not a technical spec. */
  crankRadius?: number;
  /** Educational proportion in scene units, not a technical spec. */
  rodLength?: number;
  cycleSeconds?: number;
  axis?: IvfAxis;
  angleDeg?: number;
}

export interface IvfAnimation {
  id: IvfSlug;
  type: IvfAnimationType;
  label: IvfLocalizedText;
  /** Component ids animated by this animation. */
  targets: IvfSlug[];
  params?: IvfAnimationParams;
}

export interface IvfAsset {
  id: IvfSlug;
  /** Relative `.glb` path inside the package or `procedural:<id>`. */
  path: string;
  sha256?: string;
  bytes?: number;
  /** Id of a declared license. */
  license: IvfSlug;
  demonstration?: boolean;
  description?: IvfLocalizedText;
}

export type IvfSpdx = "MIT" | "CC0-1.0" | "CC-BY-4.0";

export interface IvfLicense {
  id: IvfSlug;
  spdx: IvfSpdx;
  holder: string;
  attribution?: string;
  url?: string;
}

export type IvfReferenceKind = "book" | "manual" | "article" | "website" | "other";

export interface IvfReference {
  id: IvfSlug;
  kind: IvfReferenceKind;
  title: string;
  author?: string;
  publisher?: string;
  year?: number;
  url?: string;
  /** ISO date `YYYY-MM-DD`. */
  accessed?: string;
  locator?: string;
}

export interface IvfManifest {
  ivfVersion: "0.1";
  id: IvfSlug;
  name?: IvfLocalizedText;
  history?: IvfLocalizedText;
  vehicle: IvfVehicle;
  specs: IvfSpec[];
  systems: IvfSystem[];
  components: IvfComponent[];
  cameras?: IvfCamera[];
  animations?: IvfAnimation[];
  assets: IvfAsset[];
  licenses: IvfLicense[];
  references: IvfReference[];
}
