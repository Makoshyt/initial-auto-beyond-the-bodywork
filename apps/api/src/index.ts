/**
 * Public surface of the catalog REST API (Fastify).
 * The process entry point is `server.ts`; `buildApp` is the factory used by tests.
 */
export const API_NAME = "initial-auto-api" as const;

export { API_PREFIX, buildApp } from "./app.js";
export type { BuildAppOptions, LogDestination } from "./app.js";
export { ConfigError, loadConfig } from "./config.js";
export type { AppConfig, LogLevel } from "./config.js";
export { createMemoryRepositories, createPgRepositories } from "./catalog/repositories.js";
export type { Repositories } from "./catalog/repositories.js";
