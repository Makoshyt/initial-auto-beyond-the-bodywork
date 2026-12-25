/** HttpVehicleRepository with a fake fetch: no test here touches the network. */
import { afterEach, describe, expect, it, vi } from "vitest";
import manifestJson from "../../../../packages/ivf-examples/ae86-demo/vehicle.ivf.json";
import { createVehicleRepository, parseApiBaseUrl } from "./createVehicleRepository";
import { type FetchLike, HttpVehicleRepository, MAX_PAGES, parseVehicleSummary } from "./httpVehicleRepository";
import { staticIvfRepository } from "./staticIvfRepository";

/* eslint-disable @typescript-eslint/no-explicit-any */
const BASE = "https://api.example.invalid/api/v1";
const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

/** Same shape as VehicleSummaryDto in apps/api/src/modules/vehicles/dto.ts. */
function summaryDto(slug = "ae86-demo"): any {
  const engine = manifestJson.specs.find((s) => s.key === "engine.code")!;
  return {
    slug,
    name: manifestJson.name,
    manufacturer: { slug: "toyota", name: manifestJson.vehicle.manufacturer },
    model: manifestJson.vehicle.model,
    generation: manifestJson.vehicle.generation,
    version: manifestJson.vehicle.version,
    years: { start: manifestJson.vehicle.years.start, end: null },
    demonstration: true,
    keySpecs: { engine: { ...clone(engine), label: null, sourceRef: null } },
  };
}

function setup(fetch: FetchLike, timeoutMs?: number) {
  const onInvalid = vi.fn();
  const mock = vi.fn(fetch);
  const repo = new HttpVehicleRepository(BASE, {
    fetch: mock,
    onInvalid,
    ...(timeoutMs === undefined ? {} : { timeoutMs }),
  });
  return { repo, mock, onInvalid };
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("getVehicle", () => {
  it("reads and validates the manifest, and caches it for the session", async () => {
    const { repo, mock } = setup(async () => json(manifestJson));
    const [first, second] = await Promise.all([repo.getVehicle("ae86-demo"), repo.getVehicle("ae86-demo")]);
    const third = await repo.getVehicle("ae86-demo");
    expect(first).toEqual({ status: "ok", vehicleId: "ae86-demo", manifest: manifestJson });
    expect(second).toBe(first);
    expect(third).toBe(first);
    expect(mock).toHaveBeenCalledTimes(1);
    expect(mock.mock.calls[0]![0]).toBe(`${BASE}/vehicles/ae86-demo/ivf`);
    expect(mock.mock.calls[0]![1]).toMatchObject({ credentials: "omit" });
  });

  it.each([undefined, "", "AE86", "../secret"])("does not send a request for the malformed id %s", async (id) => {
    const { repo, mock } = setup(async () => json(manifestJson));
    expect((await repo.getVehicle(id)).status).toBe("not-found");
    expect(mock).not.toHaveBeenCalled();
  });

  it("maps 404 to not-found without caching it", async () => {
    const { repo, mock } = setup(async () => json({ title: "Not Found", status: 404 }, 404));
    expect(await repo.getVehicle("rx7-fd")).toEqual({ status: "not-found", vehicleId: "rx7-fd" });
    await repo.getVehicle("rx7-fd");
    expect(mock).toHaveBeenCalledTimes(2);
  });

  it("rejects manifests that fail the IVF validator or belong to another vehicle", async () => {
    const hostile = clone(manifestJson) as any;
    hostile.assets[0].path = "https://example.invalid/model.glb";
    const first = setup(async () => json(hostile));
    expect((await first.repo.getVehicle("ae86-demo")).status).toBe("invalid");
    expect(first.onInvalid).toHaveBeenCalledTimes(1);

    const other = await setup(async () => json(manifestJson)).repo.getVehicle("other-car");
    expect(other).toMatchObject({ status: "invalid", errors: [{ path: "/id" }] });
  });

  it("rejects on server errors, network errors and non-JSON answers", async () => {
    await expect(setup(async () => json({}, 503)).repo.getVehicle("ae86-demo")).rejects.toMatchObject({
      kind: "http",
      status: 503,
    });
    const offline = setup(async () => {
      throw new TypeError("Failed to fetch");
    });
    await expect(offline.repo.getVehicle("ae86-demo")).rejects.toMatchObject({ kind: "network" });
    const html = setup(async () => new Response("<!doctype html>"));
    await expect(html.repo.getVehicle("ae86-demo")).rejects.toMatchObject({ kind: "invalid-response" });
  });

  it("does not cache failures, so a retry can succeed", async () => {
    let calls = 0;
    const { repo } = setup(async () => (++calls === 1 ? json({}, 500) : json(manifestJson)));
    await expect(repo.getVehicle("ae86-demo")).rejects.toMatchObject({ kind: "http" });
    expect((await repo.getVehicle("ae86-demo")).status).toBe("ok");
  });

  it("aborts the request after the timeout", async () => {
    vi.useFakeTimers();
    let signal: AbortSignal | null | undefined;
    const { repo } = setup((_url, init) => {
      signal = init.signal;
      return new Promise((_resolve, reject) => {
        init.signal!.addEventListener("abort", () => reject(new Error("aborted")));
      });
    }, 1_000);
    const assertion = expect(repo.getVehicle("ae86-demo")).rejects.toMatchObject({ kind: "timeout" });
    await vi.advanceTimersByTimeAsync(999);
    expect(signal!.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(signal!.aborted).toBe(true);
    await assertion;
  });

  it("clears the timer when the answer arrives", async () => {
    vi.useFakeTimers();
    await setup(async () => json(manifestJson)).repo.getVehicle("ae86-demo");
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("listVehicles", () => {
  it("follows the cursor, sorts the vehicles and caches the list", async () => {
    const alpha = summaryDto("z-car");
    alpha.manufacturer.name = "Alpha";
    const { repo, mock } = setup(async (url) =>
      url.includes("cursor=")
        ? json({ items: [alpha], nextCursor: null })
        : json({ items: [summaryDto()], nextCursor: "ae86-demo" }),
    );
    expect((await repo.listVehicles()).map((v) => v.id)).toEqual(["z-car", "ae86-demo"]);
    expect((await repo.listVehicles()).map((v) => v.id)).toEqual(["z-car", "ae86-demo"]);
    expect(mock.mock.calls.map(([url]) => url)).toEqual([
      `${BASE}/vehicles?limit=50`,
      `${BASE}/vehicles?limit=50&cursor=ae86-demo`,
    ]);
  });

  it("keeps values, units and status as sent, without inventing the missing ones", async () => {
    const { repo } = setup(async () => json({ items: [summaryDto()], nextCursor: null }));
    const [vehicle] = await repo.listVehicles();
    expect(vehicle).toMatchObject({ id: "ae86-demo", demonstration: true, name: manifestJson.name });
    expect(vehicle!.vehicle.years).toEqual({ start: manifestJson.vehicle.years.start });
    expect(vehicle!.keySpecs).toEqual({
      engine: { key: "engine.code", value: "4A-GE", unit: "", status: "unverified" },
    });
  });

  it("leaves invalid items out and reports them", async () => {
    const broken = { ...summaryDto("broken-car"), years: { start: "1983", end: null } };
    const { repo, onInvalid } = setup(async () => json({ items: [broken, null, summaryDto()], nextCursor: null }));
    expect((await repo.listVehicles()).map((v) => v.id)).toEqual(["ae86-demo"]);
    expect(onInvalid.mock.calls.map(([id]) => id)).toEqual(["broken-car", "unknown"]);
  });

  it("rejects malformed pages and cursors that do not advance", async () => {
    await expect(setup(async () => json([])).repo.listVehicles()).rejects.toMatchObject({ kind: "invalid-response" });
    const stuck = setup(async () => json({ items: [], nextCursor: "ae86-demo" }));
    await expect(stuck.repo.listVehicles()).rejects.toMatchObject({ kind: "invalid-response" });
    expect(stuck.mock).toHaveBeenCalledTimes(2);
  });

  it("stops after the maximum number of pages", async () => {
    let page = 1000;
    const { repo, mock } = setup(async () => json({ items: [], nextCursor: `car-${page++}` }));
    await expect(repo.listVehicles()).rejects.toMatchObject({ kind: "invalid-response" });
    expect(mock).toHaveBeenCalledTimes(MAX_PAGES);
  });

  it("does not cache failures", async () => {
    let calls = 0;
    const { repo } = setup(async () =>
      ++calls === 1 ? json({}, 500) : json({ items: [summaryDto()], nextCursor: null }),
    );
    await expect(repo.listVehicles()).rejects.toMatchObject({ kind: "http" });
    expect(await repo.listVehicles()).toHaveLength(1);
  });
});

describe("parseVehicleSummary", () => {
  it("requires the demonstration flag and a source for verified specs", () => {
    const { demonstration: _omitted, ...unflagged } = summaryDto();
    expect(parseVehicleSummary(unflagged).ok).toBe(false);

    const verified = summaryDto();
    verified.keySpecs.engine.status = "verified";
    expect(parseVehicleSummary(verified).ok).toBe(false);
    verified.keySpecs.engine.sourceRef = "some-manual";
    expect(parseVehicleSummary(verified).ok).toBe(true);
  });
});

describe("createVehicleRepository", () => {
  it.each([undefined, "", "   "])("uses the bundled packages when VITE_API_URL is %j", (value) => {
    expect(createVehicleRepository(value)).toBe(staticIvfRepository);
  });

  it("uses the API when the URL is set", async () => {
    const fetch = vi.fn<FetchLike>(async () => json(manifestJson));
    const repo = createVehicleRepository("https://api.example.invalid/", { fetch });
    expect(repo).toBeInstanceOf(HttpVehicleRepository);
    await repo.getVehicle("ae86-demo");
    expect(fetch.mock.calls[0]![0]).toBe(`${BASE}/vehicles/ae86-demo/ivf`);
  });

  it("reports an unusable URL without printing it and uses the bundled packages", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(createVehicleRepository("ftp://host.invalid")).toBe(staticIvfRepository);
    expect(error).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(error.mock.calls)).not.toContain("host.invalid");
  });

  it.each([
    ["http://127.0.0.1:3000", "http://127.0.0.1:3000/api/v1"],
    ["https://host.invalid/base/", "https://host.invalid/base/api/v1"],
    ["https://host.invalid/api/v1/", "https://host.invalid/api/v1"],
    ["host.invalid", null],
    ["/api", null],
    ["javascript:alert(1)", null],
    ["https://host.invalid/?a=1", null],
  ])("parseApiBaseUrl(%s) = %s", (value, expected) => {
    expect(parseApiBaseUrl(value)).toBe(expected);
  });
});
