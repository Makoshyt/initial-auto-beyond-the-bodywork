/**
 * GET /health (outside /api/v1): 200 when the API can serve the catalog, 503 when the
 * database does not answer in time. The cause is only logged, never sent to the client.
 */
import type { FastifyPluginAsync } from "fastify";
import { HttpProblem } from "../../shared/errors.js";
import { responses } from "../../shared/schemas.js";

export interface HealthRoutesOptions {
  /** Rejects when the data source is unavailable; absent when there is nothing to check. */
  ping?: (() => Promise<void>) | undefined;
  /** Maximum wait for `ping`. */
  timeoutMs?: number;
}

const healthSchema = {
  type: "object",
  required: ["status"],
  properties: { status: { type: "string", enum: ["ok"] } },
} as const;

async function withTimeout(task: Promise<void>, ms: number): Promise<void> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error(`no answer in ${ms} ms`)), ms);
  });
  try {
    await Promise.race([task, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

export const healthRoutes: FastifyPluginAsync<HealthRoutesOptions> = async (app, { ping, timeoutMs = 2000 }) => {
  app.get(
    "/health",
    {
      schema: {
        operationId: "getHealth",
        tags: ["health"],
        summary: "Service health, including the database",
        response: responses("The API can serve the catalog", healthSchema, [503]),
      },
    },
    async (request, reply) => {
      reply.header("cache-control", "no-store");
      if (ping) {
        try {
          await withTimeout(ping(), timeoutMs);
        } catch (error) {
          request.log.error({ err: { message: (error as Error).message } }, "health check failed");
          throw new HttpProblem(503, "The catalog database is unavailable.");
        }
      }
      return { status: "ok" };
    },
  );
};
