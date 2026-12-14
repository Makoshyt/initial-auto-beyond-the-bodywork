import { spawnSync } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { runCli, type CliIo } from "../../packages/ivf/src/cli.js";
import {
  CLI_FILE,
  EXAMPLES_DIR,
  EXAMPLE_DIR,
  EXAMPLE_FILE,
  INVALID_CASES,
  ROOT,
  buildInvalid,
  loadExample,
  oversizedManifestText,
} from "./fixtures.js";

function capture(): { io: CliIo; out: string[]; err: string[]; text: () => string } {
  const out: string[] = [];
  const err: string[] = [];
  return {
    io: { out: (l) => out.push(l), err: (l) => err.push(l) },
    out,
    err,
    text: () => [...out, ...err].join("\n"),
  };
}

let tmp: string;

beforeEach(async () => {
  tmp = await mkdtemp(path.join(os.tmpdir(), "ivf-tests-cli-"));
});

afterEach(async () => {
  await rm(tmp, { recursive: true, force: true });
});

async function writeManifest(dir: string, content: unknown, name = "vehicle.ivf.json"): Promise<string> {
  await mkdir(dir, { recursive: true });
  const file = path.join(dir, name);
  await writeFile(file, typeof content === "string" ? content : JSON.stringify(content, null, 2));
  return file;
}

describe("ivf:validate CLI — exit codes (in process)", () => {
  it("exits with 0 for the ae86-demo package directory", async () => {
    const c = capture();
    expect(await runCli([EXAMPLE_DIR], c.io, ROOT)).toBe(0);
    expect(c.out.at(-1)).toBe("1 valid, 0 invalid");
  });

  it("exits with 0 for the manifest file and for the examples tree", async () => {
    expect(await runCli([EXAMPLE_FILE], capture().io, ROOT)).toBe(0);
    expect(await runCli(["--", EXAMPLES_DIR], capture().io, ROOT)).toBe(0);
  });

  it.each(INVALID_CASES.map((c) => [c.name, c] as const))(
    "exits with 1 and prints the error path: %s",
    async (_name, testCase) => {
      const { manifest, path: errorPath } = buildInvalid(testCase);
      const file = await writeManifest(path.join(tmp, "pkg"), manifest);
      const c = capture();
      expect(await runCli([file], c.io, tmp)).toBe(1);
      const line = c.out.find((l) => l.startsWith(`  ${errorPath} [${testCase.kind}] `));
      expect(line, c.out.join("\n")).toBeDefined();
      expect(line).toMatch(testCase.message);
      expect(c.out.at(-1)).toBe("0 valid, 1 invalid");
    },
  );

  it("exits with 1 for a manifest above the size limit and reports the root", async () => {
    const file = await writeManifest(path.join(tmp, "big"), oversizedManifestText());
    const c = capture();
    expect(await runCli([file], c.io, tmp)).toBe(1);
    expect(c.out.some((l) => l.startsWith("  (root) [size] manifest has "))).toBe(true);
  });

  it("exits with 1 for invalid JSON", async () => {
    const file = await writeManifest(path.join(tmp, "broken"), '{"ivfVersion": "0.1",');
    const c = capture();
    expect(await runCli([file], c.io, tmp)).toBe(1);
    expect(c.out.some((l) => l.startsWith("  (root) [json] invalid JSON"))).toBe(true);
  });

  it("exits with 1 when one of several manifests is invalid", async () => {
    const bad = loadExample() as unknown as Record<string, unknown>;
    bad["unexpected"] = true;
    await writeManifest(path.join(tmp, "a-bad"), bad);
    await writeManifest(path.join(tmp, "b-good"), loadExample());
    const c = capture();
    expect(await runCli([tmp], c.io, tmp)).toBe(1);
    expect(c.text()).toContain("✖ a-bad/vehicle.ivf.json — 1 error(s)");
    expect(c.text()).toContain("  /unexpected [schema] property is not allowed by IVF 0.1");
    expect(c.text()).toContain("✔ b-good/vehicle.ivf.json");
    expect(c.out.at(-1)).toBe("1 valid, 1 invalid");
  });

  it("exits with 1 for a path that does not exist", async () => {
    const c = capture();
    expect(await runCli([path.join(tmp, "missing")], c.io, tmp)).toBe(1);
    expect(c.text()).toContain("path not found");
  });

  it("exits with 1 for a directory without manifests", async () => {
    await mkdir(path.join(tmp, "empty"));
    const c = capture();
    expect(await runCli([path.join(tmp, "empty")], c.io, tmp)).toBe(1);
    expect(c.text()).toContain("no *.ivf.json manifest found");
  });

  it("exits with 1 when a declared GLB path escapes the package, even if the file exists", async () => {
    const manifest = loadExample();
    manifest.assets.push({
      id: "body-glb",
      path: "../outside.glb",
      sha256: "b".repeat(64),
      bytes: 10,
      license: manifest.licenses[0]!.id,
    });
    const file = await writeManifest(path.join(tmp, "pkg"), manifest);
    await writeFile(path.join(tmp, "outside.glb"), "0123456789");
    const c = capture();
    expect(await runCli([file], c.io, tmp)).toBe(1);
    expect(c.out.some((l) => l.startsWith("  /assets/1/path ["))).toBe(true);
  });

  it("exits with 2 without arguments or with an unknown option", async () => {
    const none = capture();
    expect(await runCli([], none.io, tmp)).toBe(2);
    expect(none.err.join("\n")).toContain("Usage:");

    const unknown = capture();
    expect(await runCli(["--fix", EXAMPLE_DIR], unknown.io, tmp)).toBe(2);
    expect(unknown.err[0]).toBe("Unknown option: --fix");
  });

  it("exits with 0 for --help", async () => {
    const c = capture();
    expect(await runCli(["--help"], c.io, tmp)).toBe(0);
    expect(c.out.join("\n")).toContain("Exit codes: 0 valid, 1 invalid, 2 usage.");
  });
});

/** Runs the real CLI in a child Node.js process (tsx loader, no network). */
function runProcess(args: string[]) {
  return spawnSync(process.execPath, ["--import", "tsx", CLI_FILE, ...args], {
    cwd: ROOT,
    encoding: "utf8",
    timeout: 60_000,
    env: { ...process.env, INIT_CWD: ROOT, NO_COLOR: "1" },
  });
}

describe("ivf:validate CLI — process exit code", () => {
  it("exits the process with 0 for the example", { timeout: 60_000 }, () => {
    const result = runProcess([EXAMPLE_DIR]);
    expect(result.error).toBeUndefined();
    expect(result.stdout).toContain("1 valid, 0 invalid");
    expect(result.status).toBe(0);
  });

  it("exits the process with 1 for an invalid manifest", { timeout: 60_000 }, async () => {
    const manifest = loadExample();
    manifest.references[0]!.url = "javascript:alert(1)";
    const file = await writeManifest(path.join(tmp, "pkg"), manifest);
    const result = runProcess([file]);
    expect(result.error).toBeUndefined();
    expect(result.stdout).toContain("  /references/0/url [schema]");
    expect(result.status).toBe(1);
  });

  it("exits the process with 2 without arguments", { timeout: 60_000 }, () => {
    const result = runProcess([]);
    expect(result.error).toBeUndefined();
    expect(result.stderr).toContain("Usage:");
    expect(result.status).toBe(2);
  });
});
