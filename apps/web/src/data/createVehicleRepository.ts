/**
 * Chooses the vehicle data source from `VITE_API_URL` (read at build time by Vite):
 * the catalog API when it is set, the bundled IVF packages when it is not, so the
 * frontend can be deployed as static files only.
 */
import { HttpVehicleRepository, type HttpVehicleRepositoryOptions } from "./httpVehicleRepository";
import { staticIvfRepository } from "./staticIvfRepository";
import type { VehicleRepository } from "./vehicleRepository";

const API_PREFIX = "/api/v1";

/**
 * Versioned API root for an address such as `https://host` or `https://host/base/`
 * (`/api/v1` is added when missing). Null when it is not a plain absolute http(s) URL.
 */
export function parseApiBaseUrl(value: string): string | null {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  if (url.username || url.password || url.search || url.hash) return null;
  const path = url.pathname.replace(/\/+$/, "");
  return `${url.origin}${path.endsWith(API_PREFIX) ? path : `${path}${API_PREFIX}`}`;
}

export function createVehicleRepository(
  apiUrl: string | undefined,
  options: HttpVehicleRepositoryOptions = {},
): VehicleRepository {
  const value = apiUrl?.trim();
  if (!value) return staticIvfRepository;
  const baseUrl = parseApiBaseUrl(value);
  if (baseUrl === null) {
    // The value is not printed: it could contain credentials.
    console.error("[INITIAL AUTO] VITE_API_URL is not a valid http(s) URL; using the bundled vehicle packages");
    return staticIvfRepository;
  }
  return new HttpVehicleRepository(baseUrl, options);
}
