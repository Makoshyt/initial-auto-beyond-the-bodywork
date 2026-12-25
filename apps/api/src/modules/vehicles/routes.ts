/** HTTP routes of the vehicles domain (mounted under /api/v1). */
import type { FastifyPluginAsync } from "fastify";
import { responses, slugParamsSchema } from "../../shared/schemas.js";
import {
  ivfManifestSchema,
  listVehiclesQuerySchema,
  vehicleDetailSchema,
  vehiclePageSchema,
  type ListVehiclesQuery,
} from "./dto.js";
import type { VehicleService } from "./service.js";

export interface VehicleRoutesOptions {
  service: VehicleService;
}

export const vehicleRoutes: FastifyPluginAsync<VehicleRoutesOptions> = async (app, { service }) => {
  app.get<{ Querystring: ListVehiclesQuery }>(
    "/vehicles",
    {
      schema: {
        operationId: "listVehicles",
        tags: ["vehicles"],
        summary: "List vehicles available in the catalog",
        querystring: listVehiclesQuerySchema,
        response: responses("Page of vehicles, sorted by slug", vehiclePageSchema, [400]),
      },
    },
    async (request) => service.list(request.query),
  );

  app.get<{ Params: { slug: string } }>(
    "/vehicles/:slug",
    {
      schema: {
        operationId: "getVehicle",
        tags: ["vehicles"],
        summary: "Get a vehicle with its technical sheet, systems and references",
        params: slugParamsSchema,
        response: responses("The vehicle", vehicleDetailSchema, [400, 404]),
      },
    },
    async (request) => service.get(request.params.slug),
  );

  app.get<{ Params: { slug: string } }>(
    "/vehicles/:slug/ivf",
    {
      schema: {
        operationId: "getVehicleManifest",
        tags: ["vehicles"],
        summary: "Get the IVF manifest of a vehicle, rebuilt from the catalog",
        params: slugParamsSchema,
        response: responses("The IVF manifest", ivfManifestSchema, [400, 404]),
      },
    },
    async (request) => service.getManifest(request.params.slug),
  );
};
