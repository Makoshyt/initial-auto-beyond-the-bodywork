/**
 * Shared fixtures of the IVF tests: the ae86-demo example and the catalogue of
 * invalid manifests that the validator and the CLI must reject.
 *
 * Every invalid case derives from a fresh copy of the valid example and breaks
 * exactly one rule, so the expected error path is unambiguous.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { IVF_LIMITS, type IvfErrorKind, type IvfManifest } from "../../packages/ivf/src/index.js";

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
export const EXAMPLES_DIR = join(ROOT, "packages/ivf-examples");
export const EXAMPLE_DIR = join(EXAMPLES_DIR, "ae86-demo");
export const EXAMPLE_FILE = join(EXAMPLE_DIR, "vehicle.ivf.json");
export const CLI_FILE = join(ROOT, "packages/ivf/src/cli.ts");

export const EXAMPLE_TEXT = readFileSync(EXAMPLE_FILE, "utf8");

/** Fresh, mutable copy of the ae86-demo manifest. */
export function loadExample(): IvfManifest {
  return JSON.parse(EXAMPLE_TEXT) as IvfManifest;
}

export function utf8Bytes(text: string): number {
  return Buffer.byteLength(text, "utf8");
}

/** Text of the example padded with trailing whitespace (still valid JSON) up to `bytes`. */
export function paddedExampleText(bytes: number): string {
  const missing = bytes - utf8Bytes(EXAMPLE_TEXT);
  if (missing < 0) throw new Error("the example is already larger than the requested size");
  return EXAMPLE_TEXT + " ".repeat(missing);
}

/** Text of a manifest one byte above the IVF manifest limit. */
export function oversizedManifestText(): string {
  return paddedExampleText(IVF_LIMITS.manifestBytes + 1);
}

export interface InvalidCase {
  name: string;
  /** Breaks one rule of the manifest (in place) and returns the expected JSON Pointer. */
  mutate: (manifest: IvfManifest) => string;
  kind: IvfErrorKind;
  /** Substring expected in the error message. */
  message: RegExp;
}

function indexOfComponentWithRelations(manifest: IvfManifest): number {
  const index = manifest.components.findIndex((c) => (c.relations?.length ?? 0) > 0);
  if (index < 0) throw new Error("the example has no component with relations");
  return index;
}

function pushGlbAsset(manifest: IvfManifest, path: string): string {
  manifest.assets.push({
    id: "body-glb",
    path,
    sha256: "a".repeat(64),
    bytes: 1024,
    license: manifest.licenses[0]!.id,
  });
  return `/assets/${manifest.assets.length - 1}/path`;
}

/** Invalid manifests required by the IVF acceptance criteria (size is covered separately). */
export const INVALID_CASES: InvalidCase[] = [
  {
    name: "extra field at the root",
    mutate: (m) => {
      (m as unknown as Record<string, unknown>)["script"] = "alert(1)";
      return "/script";
    },
    kind: "schema",
    message: /not allowed/,
  },
  {
    name: "extra field inside a component",
    mutate: (m) => {
      (m.components[0] as unknown as Record<string, unknown>)["shader"] = "void main() {}";
      return "/components/0/shader";
    },
    kind: "schema",
    message: /not allowed/,
  },
  {
    name: "relation to a component that does not exist",
    mutate: (m) => {
      const i = indexOfComponentWithRelations(m);
      m.components[i]!.relations![0]!.target = "does-not-exist";
      return `/components/${i}/relations/0/target`;
    },
    kind: "semantic",
    message: /"does-not-exist" is not a declared component/,
  },
  {
    name: "spec sourceRef to a reference that does not exist",
    mutate: (m) => {
      m.specs[0]!.sourceRef = "missing-ref";
      return "/specs/0/sourceRef";
    },
    kind: "semantic",
    message: /sourceRef "missing-ref" is not declared/,
  },
  {
    name: "relation sourceRef to a reference that does not exist",
    mutate: (m) => {
      const i = indexOfComponentWithRelations(m);
      m.components[i]!.relations![0]!.sourceRef = "missing-ref";
      return `/components/${i}/relations/0/sourceRef`;
    },
    kind: "semantic",
    message: /sourceRef "missing-ref" is not declared/,
  },
  {
    name: "asset path escaping the package ('../x.glb')",
    mutate: (m) => pushGlbAsset(m, "../x.glb"),
    kind: "schema",
    message: /./,
  },
  {
    name: "asset path escaping the package ('models/../../x.glb')",
    mutate: (m) => pushGlbAsset(m, "models/../../x.glb"),
    kind: "schema",
    message: /./,
  },
  {
    name: "absolute asset path ('/etc/x.glb')",
    mutate: (m) => pushGlbAsset(m, "/etc/x.glb"),
    kind: "schema",
    message: /./,
  },
  {
    name: "reference URL with the 'javascript:' scheme",
    mutate: (m) => {
      m.references[0]!.url = "javascript:alert(1)";
      return "/references/0/url";
    },
    kind: "schema",
    message: /pattern/,
  },
  {
    name: "license URL with the 'javascript:' scheme (mixed case)",
    mutate: (m) => {
      m.licenses[0]!.url = "JavaScript:alert(document.cookie)";
      return "/licenses/0/url";
    },
    kind: "schema",
    message: /pattern/,
  },
  {
    name: "duplicate component id",
    mutate: (m) => {
      const copy = structuredClone(m.components[1]!);
      copy.nodeName = `${copy.nodeName}-copy`;
      m.components.push(copy);
      return `/components/${m.components.length - 1}/id`;
    },
    kind: "semantic",
    message: /duplicate id/,
  },
  {
    name: "duplicate reference id",
    mutate: (m) => {
      m.references.push(structuredClone(m.references[0]!));
      return `/references/${m.references.length - 1}/id`;
    },
    kind: "semantic",
    message: /duplicate id/,
  },
];

/** Applies an invalid case to a fresh copy of the example. */
export function buildInvalid(testCase: InvalidCase): { manifest: IvfManifest; path: string } {
  const manifest = loadExample();
  const path = testCase.mutate(manifest);
  return { manifest, path };
}
