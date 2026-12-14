import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { checkAssets, runCli, sanitize, type CliIo } from "./cli.js";
import { IVF_LIMITS } from "./limits.js";
import type { IvfManifest } from "./types.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const EXAMPLES = path.resolve(HERE, "../../ivf-examples");
const AE86 = path.join(EXAMPLES, "ae86-demo/vehicle.ivf.json");

function capture(): { io: CliIo; out: string[]; err: string[] } {
  const out: string[] = [];
  const err: string[] = [];
  return { io: { out: (l) => out.push(l), err: (l) => err.push(l) }, out, err };
}

async function loadExample(): Promise<IvfManifest> {
  return JSON.parse(await readFile(AE86, "utf8")) as IvfManifest;
}

let tmp: string;

beforeEach(async () => {
  tmp = await mkdtemp(path.join(os.tmpdir(), "ivf-cli-"));
});

afterEach(async () => {
  await rm(tmp, { recursive: true, force: true });
});

async function writeManifest(dir: string, name: string, value: unknown): Promise<string> {
  await mkdir(dir, { recursive: true });
  const file = path.join(dir, name);
  await writeFile(file, typeof value === "string" ? value : JSON.stringify(value, null, 2));
  return file;
}

const GLB_BYTES = Buffer.from("glTF demo bytes for hashing only — never parsed");
const GLB_SHA = createHash("sha256").update(GLB_BYTES).digest("hex");

async function manifestWithGlb(
  dir: string,
  asset: { path: string; sha256?: string; bytes?: number },
): Promise<string> {
  const manifest = await loadExample();
  const license = manifest.licenses[0]!.id;
  manifest.assets.push({
    id: "body-glb",
    path: asset.path,
    sha256: asset.sha256 ?? GLB_SHA,
    bytes: asset.bytes ?? GLB_BYTES.length,
    license,
  });
  return writeManifest(dir, "vehicle.ivf.json", manifest);
}

describe("ivf:validate CLI", () => {
  it("accepts the ae86-demo example and exits with 0", async () => {
    const manifest = await loadExample();
    const c = capture();
    const code = await runCli(["ae86-demo"], c.io, EXAMPLES);
    expect(code).toBe(0);
    expect(c.out.join("\n")).toContain(
      `✔ ae86-demo/vehicle.ivf.json — valid IVF 0.1 (${manifest.components.length} components)`,
    );
    expect(c.out.at(-1)).toBe("1 valid, 0 invalid");
  });

  it("finds manifests recursively in the examples directory", async () => {
    const c = capture();
    expect(await runCli(["--", EXAMPLES], c.io, EXAMPLES)).toBe(0);
    expect(c.out.some((l) => l.startsWith("✔ ae86-demo/vehicle.ivf.json"))).toBe(true);
  });

  it("accepts a manifest file path directly", async () => {
    const c = capture();
    expect(await runCli([AE86], c.io, EXAMPLES)).toBe(0);
    expect(c.out.at(-1)).toBe("1 valid, 0 invalid");
  });

  it("rejects an invalid manifest with the error path and exits with 1", async () => {
    const manifest = (await loadExample()) as unknown as Record<string, unknown>;
    delete manifest["vehicle"];
    await writeManifest(tmp, "broken.ivf.json", manifest);
    const c = capture();
    expect(await runCli(["."], c.io, tmp)).toBe(1);
    const text = c.out.join("\n");
    expect(text).toContain("✖ broken.ivf.json");
    expect(text).toMatch(/\/vehicle \[schema\] required property is missing/);
    expect(c.out.at(-1)).toBe("0 valid, 1 invalid");
  });

  it("reports semantic errors with their path", async () => {
    const manifest = await loadExample();
    manifest.components[0]!.system = "does-not-exist";
    await writeManifest(tmp, "semantic.ivf.json", manifest);
    const c = capture();
    expect(await runCli([tmp], c.io, tmp)).toBe(1);
    expect(c.out.join("\n")).toMatch(/\/components\/0\/system \[semantic\] system "does-not-exist"/);
  });

  it("rejects malformed JSON", async () => {
    await writeManifest(tmp, "bad.ivf.json", "{ not json");
    const c = capture();
    expect(await runCli([tmp], c.io, tmp)).toBe(1);
    expect(c.out.join("\n")).toMatch(/\(root\) \[json\] invalid JSON/);
  });

  it("rejects an oversized manifest before parsing it", async () => {
    await writeManifest(tmp, "big.ivf.json", " ".repeat(IVF_LIMITS.manifestBytes + 1));
    const c = capture();
    expect(await runCli([tmp], c.io, tmp)).toBe(1);
    expect(c.out.join("\n")).toMatch(/\(root\) \[size\] manifest has \d+ bytes; the limit is 262144 bytes/);
  });

  it("validates every manifest and fails when any of them is invalid", async () => {
    await writeManifest(path.join(tmp, "a"), "good.ivf.json", await loadExample());
    await writeManifest(path.join(tmp, "b"), "bad.ivf.json", "[]");
    await writeManifest(tmp, "ignored.json", "{}");
    const c = capture();
    expect(await runCli([tmp], c.io, tmp)).toBe(1);
    expect(c.out.some((l) => l.startsWith("✔ a/good.ivf.json"))).toBe(true);
    expect(c.out.some((l) => l.startsWith("✖ b/bad.ivf.json"))).toBe(true);
    expect(c.out.join("\n")).not.toContain("ignored.json");
    expect(c.out.at(-1)).toBe("1 valid, 1 invalid");
  });

  it("fails when the directory has no manifest or does not exist", async () => {
    const empty = capture();
    expect(await runCli([tmp], empty.io, tmp)).toBe(1);
    expect(empty.out.join("\n")).toContain("no *.ivf.json manifest found");
    const missing = capture();
    expect(await runCli(["nope"], missing.io, tmp)).toBe(1);
    expect(missing.out.join("\n")).toContain("✖ nope — path not found");
  });

  it("prints usage and exits with 2 without arguments or with unknown options", async () => {
    const none = capture();
    expect(await runCli([], none.io, tmp)).toBe(2);
    expect(none.err.join("\n")).toContain("Usage:");
    const unknown = capture();
    expect(await runCli(["--exec", "x"], unknown.io, tmp)).toBe(2);
    expect(unknown.err[0]).toBe("Unknown option: --exec");
    const help = capture();
    expect(await runCli(["--help"], help.io, tmp)).toBe(0);
    expect(help.out.join("\n")).toContain("Usage:");
  });

  it("does not follow symbolic links to manifests", async () => {
    const outside = path.join(tmp, "outside");
    await writeManifest(outside, "real.ivf.json", "{ invalid");
    const pkg = path.join(tmp, "pkg");
    await mkdir(pkg);
    await symlink(path.join(outside, "real.ivf.json"), path.join(pkg, "link.ivf.json"));
    await symlink(outside, path.join(pkg, "linked-dir"));
    const c = capture();
    expect(await runCli(["pkg"], c.io, tmp)).toBe(1);
    expect(c.out.join("\n")).toContain("no *.ivf.json manifest found");
    const direct = capture();
    expect(await runCli(["pkg/link.ivf.json"], direct.io, tmp)).toBe(1);
    expect(direct.out.join("\n")).toContain("refusing to follow a symbolic link");
  });

  it("escapes terminal control characters coming from the package", async () => {
    await writeManifest(tmp, "evil\u001b[2J.ivf.json", "{ \u001b]0;pwned\u0007 }");
    const c = capture();
    expect(await runCli([tmp], c.io, tmp)).toBe(1);
    for (const line of c.out) expect(line).not.toMatch(/[\u0000-\u001F\u007F]/);
    expect(c.out.join("\n")).toContain("evil\\u001b[2J.ivf.json");
    const rtlOverride = String.fromCharCode(0x202e);
    expect(sanitize(`a${rtlOverride}b`)).toBe("a\\u202eb");
  });
});

describe("GLB asset checks", () => {
  it("accepts a GLB whose size and sha256 match", async () => {
    await mkdir(path.join(tmp, "models"), { recursive: true });
    await writeFile(path.join(tmp, "models/body.glb"), GLB_BYTES);
    await manifestWithGlb(tmp, { path: "models/body.glb" });
    const c = capture();
    expect(await runCli([tmp], c.io, tmp)).toBe(0);
    expect(c.out.at(-1)).toBe("1 valid, 0 invalid");
  });

  it("rejects a sha256 or size mismatch", async () => {
    await writeFile(path.join(tmp, "body.glb"), GLB_BYTES);
    await manifestWithGlb(tmp, { path: "body.glb", sha256: "0".repeat(64), bytes: GLB_BYTES.length + 1 });
    const c = capture();
    expect(await runCli([tmp], c.io, tmp)).toBe(1);
    const text = c.out.join("\n");
    expect(text).toMatch(/\/assets\/1\/bytes \[asset\] declared/);
    expect(text).toMatch(/\/assets\/1\/sha256 \[asset\] sha256 mismatch/);
  });

  it("rejects a missing GLB", async () => {
    await manifestWithGlb(tmp, { path: "missing.glb" });
    const c = capture();
    expect(await runCli([tmp], c.io, tmp)).toBe(1);
    expect(c.out.join("\n")).toMatch(/\/assets\/1\/path \[asset\] asset file not found/);
  });

  it("rejects a GLB that is a symbolic link (possible escape from the package)", async () => {
    const outside = path.join(tmp, "outside");
    await mkdir(outside);
    await writeFile(path.join(outside, "secret.glb"), GLB_BYTES);
    const pkg = path.join(tmp, "pkg");
    await mkdir(pkg);
    await symlink(path.join(outside, "secret.glb"), path.join(pkg, "body.glb"));
    await manifestWithGlb(pkg, { path: "body.glb" });
    const c = capture();
    expect(await runCli(["pkg"], c.io, tmp)).toBe(1);
    expect(c.out.join("\n")).toMatch(/\/assets\/1\/path \[asset\] asset path must not go through symbolic links/);
  });

  it("rejects a GLB reached through a symlinked directory outside the package", async () => {
    const outside = path.join(tmp, "outside");
    await mkdir(outside);
    await writeFile(path.join(outside, "body.glb"), GLB_BYTES);
    const pkg = path.join(tmp, "pkg");
    await mkdir(pkg);
    await symlink(outside, path.join(pkg, "models"));
    const manifestFile = await manifestWithGlb(pkg, { path: "models/body.glb" });
    const manifest = JSON.parse(await readFile(manifestFile, "utf8")) as IvfManifest;
    const errors = await checkAssets(manifest, pkg);
    expect(errors).toEqual([
      { path: "/assets/1/path", kind: "asset", message: "asset path must not go through symbolic links" },
    ]);
  });
});

describe("CLI source safety", () => {
  it("never loads or executes code from a package", async () => {
    const source = await readFile(path.join(HERE, "cli.ts"), "utf8");
    expect(source).not.toMatch(/\beval\s*\(/);
    expect(source).not.toMatch(/new Function\b/);
    expect(source).not.toMatch(/\bimport\s*\(/);
    expect(source).not.toMatch(/\brequire\s*\(/);
    expect(source).not.toMatch(/node:(child_process|vm|worker_threads)/);
  });
});
