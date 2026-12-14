import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const DOC = join(ROOT, "docs/pt-BR/01-discovery.md");

describe("docs/pt-BR/01-discovery.md", () => {
  it("exists", () => {
    expect(existsSync(DOC)).toBe(true);
  });

  const text = existsSync(DOC) ? readFileSync(DOC, "utf8") : "";

  it.each([
    "Análise qualitativa de categorias de concorrentes",
    "Configuradores de montadoras",
    "Visualizadores educacionais de motor",
    "Galerias e repositórios de modelos 3D",
    "Diferenciais",
    "Referências visuais",
    "Estratégia de performance",
    "Riscos",
    "Escopo do MVP",
  ])("has section '%s'", (section) => {
    expect(text).toMatch(new RegExp(`^#{2,3} .*${section}`, "m"));
  });

  it("marks unverified points with 'a verificar'", () => {
    expect(text).toContain("**a verificar**");
  });

  it("does not present percentages or market figures", () => {
    expect(text).not.toMatch(/\d+(?:[.,]\d+)?\s*%/);
    expect(text).not.toMatch(/\b(?:milhões|bilhões|million|billion)\b/i);
  });
});
