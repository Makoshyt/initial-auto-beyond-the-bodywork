import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const DOC = join(ROOT, "docs/pt-BR/02-modelos-3d-e-licencas.md");

describe("docs/pt-BR/02-modelos-3d-e-licencas.md", () => {
  it("exists", () => {
    expect(existsSync(DOC)).toBe(true);
  });

  const text = existsSync(DOC) ? readFileSync(DOC, "utf8") : "";

  it.each([
    "Critérios de aceitação de modelos",
    "Autoria",
    "Licença",
    "Redistribuição",
    "Modificação",
    "Atribuição",
    "Hospedagem pública",
    "Licenças aceitas",
    "Licenças rejeitadas",
    "Checklist de verificação",
    "Decisão para o MVP",
  ])("has section '%s'", (section) => {
    expect(text).toMatch(new RegExp(`^#{2,3} .*${section}`, "m"));
  });

  it("lists accepted licenses CC0 and CC BY 4.0", () => {
    const accepted = text.split(/^## Licenças aceitas/m)[1]?.split(/^## /m)[0] ?? "";
    expect(accepted).toContain("CC0");
    expect(accepted).toContain("CC BY 4.0");
  });

  it("rejects NC/ND licenses and game rips", () => {
    const rejected = text.split(/^## Licenças rejeitadas/m)[1]?.split(/^## /m)[0] ?? "";
    expect(rejected).toMatch(/NC/);
    expect(rejected).toMatch(/ND/);
    expect(rejected).toMatch(/[Rr]ipage(m|ns) de jogos/);
  });

  it("has a checklist with checkbox items", () => {
    const checklist = text.split(/^## Checklist de verificação/m)[1]?.split(/^## /m)[0] ?? "";
    expect((checklist.match(/^- \[ \] /gm) ?? []).length).toBeGreaterThanOrEqual(5);
  });

  it("records the MVP decision with the demonstration label", () => {
    const decision = text.split(/^## Decisão para o MVP/m)[1]?.split(/^## /m)[0] ?? "";
    expect(decision).toMatch(/geometria procedural própria/i);
    expect(decision).toContain("Demonstration geometry — not an exact replica");
  });

  it("does not present percentages or market figures", () => {
    expect(text).not.toMatch(/\d+(?:[.,]\d+)?\s*%/);
    expect(text).not.toMatch(/\b(?:milhões|bilhões|million|billion)\b/i);
  });
});
