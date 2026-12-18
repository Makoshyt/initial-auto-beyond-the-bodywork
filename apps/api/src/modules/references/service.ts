/** Business rules of the references domain (no HTTP, no SQL). */
import { NotFoundError } from "../../shared/errors.js";
import { toReferenceDto, type ReferenceListDto } from "./dto.js";
import type { ReferenceRepository } from "./repository.js";

export class ReferenceService {
  constructor(private readonly repository: ReferenceRepository) {}

  async listByVehicle(vehicleSlug: string): Promise<ReferenceListDto> {
    const records = await this.repository.listByVehicle(vehicleSlug);
    if (!records) throw new NotFoundError(`Vehicle "${vehicleSlug}" was not found.`);
    return { items: records.map(toReferenceDto) };
  }
}
