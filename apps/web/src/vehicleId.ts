/**
 * Vehicle ids in URLs are IVF slugs: lowercase letters, digits and single
 * hyphens, 1–64 characters. Anything else renders the 404 page.
 */
const VEHICLE_ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function isValidVehicleId(value: string | undefined): value is string {
  return typeof value === "string" && value.length <= 64 && VEHICLE_ID_PATTERN.test(value);
}
