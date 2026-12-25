/**
 * Phase E6 acceptance: the data source the app really uses for each `VITE_API_URL`.
 *
 * The variable is read when VehicleRepositoryContext is first imported, so every test stubs
 * it and imports a fresh copy of the module. `fetch` is always a mock: no network.
 * Kept apart from the page tests because resetting modules duplicates the React context.
 */
import { renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import manifest from "../../../../packages/ivf-examples/ae86-demo/vehicle.ivf.json";
import type { FetchLike } from "./httpVehicleRepository";

const API_URL = "https://api.example.invalid";
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

/** Repository that pages receive when no provider replaces it. */
async function defaultRepository(apiUrl: string | undefined, fetch: FetchLike) {
  vi.stubEnv("VITE_API_URL", apiUrl);
  const fetchMock = vi.fn(fetch);
  vi.stubGlobal("fetch", fetchMock);
  const data = await import("./index");
  const { result } = renderHook(() => data.useVehicleRepository());
  return { data, fetchMock, repository: result.current };
}

/** Rejects like the real fetch when the request is aborted; otherwise never settles. */
function untilAborted(signal: AbortSignal | null | undefined): Promise<never> {
  return new Promise((_resolve, reject) => {
    signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
  });
}

beforeEach(() => {
  vi.resetModules();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("without VITE_API_URL", () => {
  it.each([undefined, ""])("reads the bundled packages and sends no request (%j)", async (apiUrl) => {
    const { data, fetchMock, repository } = await defaultRepository(apiUrl, async () => json({}, 500));
    expect(repository).toBe(data.staticIvfRepository);
    expect((await repository.listVehicles()).map((v) => v.id)).toContain("ae86-demo");
    expect(await repository.getVehicle("ae86-demo")).toMatchObject({ status: "ok", vehicleId: "ae86-demo" });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("with VITE_API_URL", () => {
  it("reads the catalog API", async () => {
    const { data, fetchMock, repository } = await defaultRepository(API_URL, async () => json(manifest));
    expect(repository).toBeInstanceOf(data.HttpVehicleRepository);
    expect((await repository.getVehicle("ae86-demo")).status).toBe("ok");
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([`${API_URL}/api/v1/vehicles/ae86-demo/ivf`]);
  });

  it("rejects an invalid manifest instead of replacing it with the bundled package", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { repository } = await defaultRepository(API_URL, async () =>
      json({ ...manifest, components: "not a list" }),
    );
    const lookup = await repository.getVehicle("ae86-demo");
    expect(lookup.status).toBe("invalid");
    expect(lookup).not.toHaveProperty("manifest");
    expect(error).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["no items", { nextCursor: null }],
    ["a missing cursor", { items: [] }],
    ["a hostile cursor", { items: [], nextCursor: "../admin" }],
  ])("rejects a vehicle page with %s", async (_name, body) => {
    const { repository } = await defaultRepository(API_URL, async () => json(body));
    await expect(repository.listVehicles()).rejects.toMatchObject({
      name: "VehicleRepositoryError",
      kind: "invalid-response",
    });
  });

  it.each<[string, FetchLike]>([
    ["the server never answers", (_url, init) => untilAborted(init.signal)],
    [
      "the body never ends",
      async (_url, init) => ({ ok: true, status: 200, text: () => untilAborted(init.signal) }) as unknown as Response,
    ],
  ])("fails with a timeout error when %s", async (_name, fetch) => {
    const { repository } = await defaultRepository(API_URL, fetch);
    const { DEFAULT_TIMEOUT_MS } = await import("./httpVehicleRepository");
    vi.useFakeTimers();
    let settled = false;
    const request = repository.listVehicles().finally(() => {
      settled = true;
    });
    const assertion = expect(request).rejects.toMatchObject({ name: "VehicleRepositoryError", kind: "timeout" });
    await vi.advanceTimersByTimeAsync(DEFAULT_TIMEOUT_MS - 1);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await assertion;
    expect(vi.getTimerCount()).toBe(0);
  });
});
