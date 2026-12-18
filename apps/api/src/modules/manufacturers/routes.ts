/** HTTP routes of the manufacturers domain (mounted under /api/v1). */
import type { FastifyPluginAsync } from "fastify";
import { slugParamsSchema } from "../../shared/schemas.js";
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
        tags: ["manufacturers"],
        summary: "List manufacturers",
        querystring: listManufacturersQuerySchema,
        response: { 200: manufacturerPageSchema },
      },
    },
    async (request) => service.list(request.query),
  );

  app.get<{ Params: { slug: string } }>(
    "/manufacturers/:slug",
    {
      schema: {
        tags: ["manufacturers"],
        summary: "Get a manufacturer",
        params: slugParamsSchema,
        response: { 200: manufacturerSchema },
      },
    },
    async (request) => service.get(request.params.slug),
  );
};
