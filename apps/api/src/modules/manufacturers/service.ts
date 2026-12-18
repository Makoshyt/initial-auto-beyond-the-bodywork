/** Business rules of the manufacturers domain (no HTTP, no SQL). */
import { NotFoundError } from "../../shared/errors.js";
import type { Page, PageQuery } from "../../shared/pagination.js";
import { toManufacturerDto, type ManufacturerDto } from "./dto.js";
import type { ManufacturerRepository } from "./repository.js";

export class ManufacturerService {
  constructor(private readonly repository: ManufacturerRepository) {}

  async list(query: PageQuery): Promise<Page<ManufacturerDto>> {
    const page = await this.repository.list(query);
    return { items: page.items.map(toManufacturerDto), nextCursor: page.nextCursor };
  }

  async get(slug: string): Promise<ManufacturerDto> {
    const record = await this.repository.findBySlug(slug);
    if (!record) throw new NotFoundError(`Manufacturer "${slug}" was not found.`);
    return toManufacturerDto(record);
  }
}
