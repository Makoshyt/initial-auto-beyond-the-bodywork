/** Business rules of the components domain (no HTTP, no SQL). */
import { NotFoundError } from "../../shared/errors.js";
import type { Page } from "../../shared/pagination.js";
import { toComponentDto, toComponentSummaryDto, type ComponentDto, type ComponentSummaryDto } from "./dto.js";
import type { ComponentListQuery, ComponentRepository } from "./repository.js";

export class ComponentService {
  constructor(private readonly repository: ComponentRepository) {}

  async listByVehicle(vehicleSlug: string, query: ComponentListQuery): Promise<Page<ComponentSummaryDto>> {
    const page = await this.repository.listByVehicle(vehicleSlug, query);
    if (!page) throw new NotFoundError(`Vehicle "${vehicleSlug}" was not found.`);
    return { items: page.items.map(toComponentSummaryDto), nextCursor: page.nextCursor };
  }

  async get(vehicleSlug: string, componentId: string): Promise<ComponentDto> {
    const record = await this.repository.findById(vehicleSlug, componentId);
    if (!record) throw new NotFoundError(`Component "${componentId}" of vehicle "${vehicleSlug}" was not found.`);
    return toComponentDto(record);
  }
}
