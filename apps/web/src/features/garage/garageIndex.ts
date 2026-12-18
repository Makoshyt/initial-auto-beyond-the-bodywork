/**
 * Pure helpers of the virtual garage (F7): turn a VehicleSummary into the editorial
 * index entry shown on /garage. No React, no Three.js.
 *
 * Values are never invented: a field the package does not declare stays `undefined`
 * and the page shows it as "not declared".
 */
import type { IvfSpec, IvfVehicle } from "../../../../../packages/ivf/src/index.js";
import type { VehicleSummary } from "../../data/vehicleRepository";
import { localizeText } from "../explorer/localize";

export interface GarageEntry {
  id: string;
  /** Position in the index, 1-based, formatted with two digits ("01"). */
  number: string;
  /** Localized package name, or "<manufacturer> <model>" when the package has none. */
  name: string;
  manufacturer: string;
  generation: string;
  /** Engine spec as declared (value, unit, status); undefined when absent. */
  engine?: { text: string; status: IvfSpec["status"] };
  years: IvfVehicle["years"];
  demonstration: boolean;
  /** Route of the technical sheet. */
  href: string;
}

/** Two-digit index number: 1 → "01", 12 → "12", 120 → "120". */
export function formatIndexNumber(position: number): string {
  return String(Math.max(1, Math.trunc(position))).padStart(2, "0");
}

/** Spec value with its unit, if any (`"4A-GE"`, `"1.6 L"`). */
export function formatSpecText(spec: Pick<IvfSpec, "value" | "unit">): string {
  const value = String(spec.value).trim();
  const unit = spec.unit.trim();
  return unit ? `${value} ${unit}` : value;
}

export function toGarageEntry(summary: VehicleSummary, position: number, language: string | undefined): GarageEntry {
  const { vehicle } = summary;
  const name = localizeText(summary.name, language) || `${vehicle.manufacturer} ${vehicle.model}`.trim();
  const engineSpec = summary.keySpecs.engine;
  return {
    id: summary.id,
    number: formatIndexNumber(position),
    name,
    manufacturer: vehicle.manufacturer,
    generation: vehicle.generation,
    ...(engineSpec ? { engine: { text: formatSpecText(engineSpec), status: engineSpec.status } } : {}),
    years: vehicle.years,
    demonstration: summary.demonstration,
    href: `/garage/${encodeURIComponent(summary.id)}`,
  };
}

/** Index entries in the repository order (already sorted by manufacturer, model and id). */
export function toGarageEntries(summaries: readonly VehicleSummary[], language: string | undefined): GarageEntry[] {
  return summaries.map((summary, i) => toGarageEntry(summary, i + 1, language));
}
