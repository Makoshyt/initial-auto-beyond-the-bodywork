/** HTTP routes of the references domain (mounted under /api/v1). */
import type { FastifyPluginAsync } from "fastify";
import { responses, slugParamsSchema } from "../../shared/schemas.js";
import { referenceListSchema } from "./dto.js";
import type { ReferenceService } from "./service.js";

export interface ReferenceRoutesOptions {
  service: ReferenceService;
}

export const referenceRoutes: FastifyPluginAsync<ReferenceRoutesOptions> = async (app, { service }) => {
  app.get<{ Params: { slug: string } }>(
    "/vehicles/:slug/references",
    {
      schema: {
        operationId: "listVehicleReferences",
        tags: ["references"],
        summary: "List the references cited by a vehicle package",
        params: slugParamsSchema,
        response: responses("Every reference of the package, sorted by id", referenceListSchema, [400, 404]),
      },
    },
    async (request) => service.listByVehicle(request.params.slug),
  );
};
