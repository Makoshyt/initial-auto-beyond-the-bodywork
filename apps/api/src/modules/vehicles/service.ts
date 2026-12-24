/** Business rules of the vehicles domain (no HTTP, no SQL). */
import type { IvfManifest } from "../../../../../packages/ivf/src/index.js";
import { NotFoundError } from "../../shared/errors.js";
import type { Page } from "../../shared/pagination.js";
import type { ReferenceRepository } from "../references/repository.js";
import {
  KEY_SPEC_KEYS,
  toVehicleDetailDto,
  toVehicleSummaryDto,
  type VehicleDetailDto,
  type VehicleSummaryDto,
} from "./dto.js";
import type { VehicleListQuery, VehicleRepository } from "./repository.js";

export class VehicleService {
  constructor(
    private readonly repository: VehicleRepository,
    private readonly references: ReferenceRepository,
  ) {}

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
    return toVehicleDetailDto(record, (await this.references.listByVehicle(slug)) ?? []);
  }

  async getManifest(slug: string): Promise<IvfManifest> {
    const manifest = await this.repository.findManifest(slug);
    if (!manifest) throw new NotFoundError(`No IVF manifest is available for vehicle "${slug}".`);
    return manifest;
  }
}
