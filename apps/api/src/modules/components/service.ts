/** Business rules of the components domain (no HTTP, no SQL). */
import { ConflictError, NotFoundError } from "../../shared/errors.js";
import type { Page } from "../../shared/pagination.js";
import {
  toComponentDto,
  toComponentSummaryDto,
  type CatalogComponentDto,
  type ComponentDto,
  type ComponentSummaryDto,
} from "./dto.js";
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

  /**
   * Component ids are unique per vehicle only. Without `vehicleSlug`, an id shared by several
   * vehicles is refused instead of silently answering with one of them.
   */
  async getFromCatalog(componentId: string, vehicleSlug?: string): Promise<CatalogComponentDto> {
    let vehicle = vehicleSlug;
    if (vehicle === undefined) {
      const [first, second] = await this.repository.findVehicleSlugs(componentId, 2);
      if (first === undefined) throw new NotFoundError(`Component "${componentId}" was not found.`);
      if (second !== undefined) {
        throw new ConflictError(
          `Component "${componentId}" exists in more than one vehicle. Choose one with the "vehicle" query parameter.`,
        );
      }
      vehicle = first;
    }
    return { vehicle, ...(await this.get(vehicle, componentId)) };
  }
}
