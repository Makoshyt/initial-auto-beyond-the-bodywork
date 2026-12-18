/** Business rules of the vehicles domain (no HTTP, no SQL). */
import { NotFoundError } from "../../shared/errors.js";
import type { Page } from "../../shared/pagination.js";
import {
  KEY_SPEC_KEYS,
  toVehicleDetailDto,
  toVehicleSummaryDto,
  type VehicleDetailDto,
  type VehicleSummaryDto,
} from "./dto.js";
import type { VehicleListQuery, VehicleRepository } from "./repository.js";

export class VehicleService {
  constructor(private readonly repository: VehicleRepository) {}

  async list(query: VehicleListQuery): Promise<Page<VehicleSummaryDto>> {
    const page = await this.repository.list(query);
    const specs = await this.repository.findSpecs(
      page.items.map((v) => v.slug),
      KEY_SPEC_KEYS,
    );
    return {
      items: page.items.map((v) => toVehicleSummaryDto(v, specs.get(v.slug) ?? [])),
      nextCursor: page.nextCursor,
    };
  }

  async get(slug: string): Promise<VehicleDetailDto> {
    const record = await this.repository.findBySlug(slug);
    if (!record) throw new NotFoundError(`Vehicle "${slug}" was not found.`);
    return toVehicleDetailDto(record);
  }
}
