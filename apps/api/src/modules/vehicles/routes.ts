/** HTTP routes of the vehicles domain (mounted under /api/v1). */
import type { FastifyPluginAsync } from "fastify";
import { slugParamsSchema } from "../../shared/schemas.js";
import { listVehiclesQuerySchema, vehicleDetailSchema, vehiclePageSchema, type ListVehiclesQuery } from "./dto.js";
import type { VehicleService } from "./service.js";

export interface VehicleRoutesOptions {
  service: VehicleService;
}

export const vehicleRoutes: FastifyPluginAsync<VehicleRoutesOptions> = async (app, { service }) => {
  app.get<{ Querystring: ListVehiclesQuery }>(
    "/vehicles",
    {
      schema: {
        tags: ["vehicles"],
        summary: "List vehicles available in the catalog",
        querystring: listVehiclesQuerySchema,
        response: { 200: vehiclePageSchema },
      },
    },
    async (request) => service.list(request.query),
  );

  app.get<{ Params: { slug: string } }>(
    "/vehicles/:slug",
    {
      schema: {
        tags: ["vehicles"],
        summary: "Get a vehicle with its technical sheet and systems",
        params: slugParamsSchema,
        response: { 200: vehicleDetailSchema },
      },
    },
    async (request) => service.get(request.params.slug),
  );
};
