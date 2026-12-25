/** HTTP routes of the manufacturers domain (mounted under /api/v1). */
import type { FastifyPluginAsync } from "fastify";
import { responses, slugParamsSchema } from "../../shared/schemas.js";
import {
  listManufacturersQuerySchema,
  manufacturerPageSchema,
  manufacturerSchema,
  type ListManufacturersQuery,
} from "./dto.js";
import type { ManufacturerService } from "./service.js";

export interface ManufacturerRoutesOptions {
  service: ManufacturerService;
}

export const manufacturerRoutes: FastifyPluginAsync<ManufacturerRoutesOptions> = async (app, { service }) => {
  app.get<{ Querystring: ListManufacturersQuery }>(
    "/manufacturers",
    {
      schema: {
        operationId: "listManufacturers",
        tags: ["manufacturers"],
        summary: "List manufacturers",
        querystring: listManufacturersQuerySchema,
        response: responses("Page of manufacturers, sorted by slug", manufacturerPageSchema, [400]),
      },
    },
    async (request) => service.list(request.query),
  );

  app.get<{ Params: { slug: string } }>(
    "/manufacturers/:slug",
    {
      schema: {
        operationId: "getManufacturer",
        tags: ["manufacturers"],
        summary: "Get a manufacturer",
        params: slugParamsSchema,
        response: responses("The manufacturer", manufacturerSchema, [400, 404]),
      },
    },
    async (request) => service.get(request.params.slug),
  );
};
