/**
 * Writes the OpenAPI document to docs/api/openapi.json: `npm run api:openapi`.
 *
 * Needs no database, network or environment variable: the app is built with an empty in-memory
 * catalog and never listens. `openapi.test.ts` fails when the committed file is out of date.
 */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { buildApp } from "../app.js";
import { createMemoryRepositories } from "../catalog/repositories.js";

export const OPENAPI_FILE = fileURLToPath(new URL("../../../../docs/api/openapi.json", import.meta.url));

export async function generateOpenApi(): Promise<object> {
  const app = buildApp(
    { corsOrigins: [], port: 0, host: "127.0.0.1", logLevel: "silent", docsEnabled: false },
    { repositories: createMemoryRepositories([]) },
  );
  try {
    await app.ready();
    return app.swagger();
  } finally {
    await app.close();
  }
}

export async function writeOpenApi(file: string = OPENAPI_FILE): Promise<void> {
  const document = await generateOpenApi();
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, `${JSON.stringify(document, null, 2)}\n`, "utf8");
}

// Runs only when executed directly (tsx apps/api/src/openapi/export.ts), never on import.
const entry = process.argv[1];
if (entry && import.meta.url === pathToFileURL(entry).href) {
  await writeOpenApi();
  process.stdout.write(`OpenAPI document written to ${path.relative(process.cwd(), OPENAPI_FILE)}\n`);
}
