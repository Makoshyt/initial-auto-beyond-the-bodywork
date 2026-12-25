/** HTTP routes of the components domain (mounted under /api/v1). */
import type { FastifyPluginAsync } from "fastify";
import { responses, slugParamsSchema } from "../../shared/schemas.js";
import {
  catalogComponentParamsSchema,
  catalogComponentQuerySchema,
  catalogComponentSchema,
  componentPageSchema,
  componentParamsSchema,
  componentSchema,
  listComponentsQuerySchema,
  type CatalogComponentQuery,
  type ComponentParams,
  type ListComponentsQuery,
} from "./dto.js";
import type { ComponentService } from "./service.js";

export interface ComponentRoutesOptions {
  service: ComponentService;
}

export const componentRoutes: FastifyPluginAsync<ComponentRoutesOptions> = async (app, { service }) => {
  app.get<{ Params: { slug: string }; Querystring: ListComponentsQuery }>(
    "/vehicles/:slug/components",
    {
      schema: {
        operationId: "listVehicleComponents",
        tags: ["components"],
        summary: "List the components of a vehicle",
        params: slugParamsSchema,
        querystring: listComponentsQuerySchema,
        response: responses("Page of components, sorted by id", componentPageSchema, [400, 404]),
      },
    },
    async (request) => service.listByVehicle(request.params.slug, request.query),
  );

  app.get<{ Params: ComponentParams }>(
    "/vehicles/:slug/components/:componentId",
    {
      schema: {
        operationId: "getVehicleComponent",
        tags: ["components"],
        summary: "Get a component with relations, failure symptoms and references",
        params: componentParamsSchema,
        response: responses("The component", componentSchema, [400, 404]),
      },
    },
    async (request) => service.get(request.params.slug, request.params.componentId),
  );

  app.get<{ Params: { id: string }; Querystring: CatalogComponentQuery }>(
    "/components/:id",
    {
      schema: {
        operationId: "getComponent",
        tags: ["components"],
        summary: "Get a component by id; `vehicle` is needed when several vehicles share the id",
        params: catalogComponentParamsSchema,
        querystring: catalogComponentQuerySchema,
        response: responses("The component and its vehicle", catalogComponentSchema, [400, 404, 409]),
      },
    },
    async (request) => service.getFromCatalog(request.params.id, request.query.vehicle),
  );
};
