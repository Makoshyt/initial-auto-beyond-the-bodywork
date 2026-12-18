/**
 * Process entry point of the catalog API: validates the environment, builds the app with
 * PostgreSQL repositories and listens on HOST:PORT. Shuts down cleanly on SIGINT/SIGTERM.
 *
 * Run with `npm run dev:api` (needs DATABASE_URL in the environment; never in a file).
 */
import { pathToFileURL } from "node:url";
import { buildApp } from "./app.js";
import { ConfigError, loadConfig } from "./config.js";

export async function start(env: NodeJS.ProcessEnv = process.env): Promise<void> {
  let config;
  try {
    config = loadConfig(env);
  } catch (error) {
    // ConfigError messages never contain variable values.
    process.stderr.write(`${error instanceof ConfigError ? error.message : "Invalid API configuration"}\n`);
    process.exitCode = 1;
    return;
  }

  const app = buildApp(config);

  const shutdown = async (signal: string) => {
    app.log.info({ signal }, "shutting down");
    await app.close();
  };
  process.once("SIGINT", () => void shutdown("SIGINT"));
  process.once("SIGTERM", () => void shutdown("SIGTERM"));

  try {
    await app.listen({ port: config.port, host: config.host });
  } catch (error) {
    app.log.error({ err: { message: (error as Error).message } }, "failed to start");
    await app.close();
    process.exitCode = 1;
  }
}

// Starts only when executed directly (tsx apps/api/src/server.ts), never on import.
const entry = process.argv[1];
if (entry && import.meta.url === pathToFileURL(entry).href) {
  void start();
}
