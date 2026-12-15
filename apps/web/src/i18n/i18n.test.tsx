import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import en from "../locales/en.json";
import ptBR from "../locales/pt-BR.json";
import { routes } from "../routes.js";
import {
  applyDocumentLanguage,
  createI18n,
  currentLanguage,
  DEFAULT_LANGUAGE,
  detectLanguage,
  i18n,
  isSupportedLanguage,
  LANGUAGE_STORAGE_KEY,
  normalizeLanguage,
  readStoredLanguage,
  setLanguage,
  storeLanguage,
  type StorageLike,
} from "./index.js";

function memoryStorage(initial: Record<string, string> = {}): StorageLike & { data: Record<string, string> } {
  const data = { ...initial };
  return {
    data,
    getItem: (key) => (key in data ? (data[key] ?? null) : null),
    setItem: (key, value) => {
      data[key] = value;
    },
  };
}

const throwingStorage: StorageLike = {
  getItem: () => {
    throw new Error("denied");
  },
  setItem: () => {
    throw new Error("denied");
  },
};

function flattenKeys(value: unknown, prefix = ""): string[] {
  if (typeof value !== "object" || value === null) return [prefix];
  return Object.entries(value).flatMap(([key, child]) => flattenKeys(child, prefix ? `${prefix}.${key}` : key));
}

function placeholders(text: string): string[] {
  return [...text.matchAll(/\{\{\s*(\w+)\s*\}\}/g)].map((m) => m[1] ?? "").sort();
}

function leaf(obj: unknown, path: string): unknown {
  return path.split(".").reduce<unknown>((acc, k) => (acc as Record<string, unknown> | undefined)?.[k], obj);
}

describe("locale resources", () => {
  const enKeys = flattenKeys(en).sort();
  const ptKeys = flattenKeys(ptBR).sort();

  it("en and pt-BR have exactly the same keys", () => {
    expect(ptKeys).toEqual(enKeys);
    expect(enKeys.length).toBeGreaterThan(20);
  });

  it("every value is a non-empty string with the same interpolation placeholders", () => {
    for (const key of enKeys) {
      const a = leaf(en, key);
      const b = leaf(ptBR, key);
      expect(typeof a, key).toBe("string");
      expect(typeof b, key).toBe("string");
      expect(String(a).trim(), key).not.toBe("");
      expect(String(b).trim(), key).not.toBe("");
      expect(placeholders(String(b)), key).toEqual(placeholders(String(a)));
    }
  });

  it("pt-BR is actually translated (core UI strings differ from English)", () => {
    for (const key of ["header.skipLink", "header.nav.garage", "landing.cta", "notFound.title", "footer.creditsHeading"]) {
      expect(leaf(ptBR, key), key).not.toBe(leaf(en, key));
    }
  });
});

describe("language detection", () => {
  it.each([
    ["en", "en"],
    ["en-US", "en"],
    ["EN_gb", "en"],
    ["pt-BR", "pt-BR"],
    ["pt", "pt-BR"],
    ["pt-PT", "pt-BR"],
    ["fr-FR", undefined],
    ["", undefined],
    ["x".repeat(40), undefined],
    [42, undefined],
    [undefined, undefined],
  ])("normalizeLanguage(%s) = %s", (input, expected) => {
    expect(normalizeLanguage(input)).toBe(expected);
  });

  it("prefers the stored choice, then the first supported browser language, then English", () => {
    expect(detectLanguage({ stored: "pt-BR", languages: ["en-US"] })).toBe("pt-BR");
    expect(detectLanguage({ languages: ["fr-FR", "pt-BR", "en"] })).toBe("pt-BR");
    expect(detectLanguage({ languages: ["de", "en-GB"] })).toBe("en");
    expect(detectLanguage({ languages: ["ja", "fr"] })).toBe(DEFAULT_LANGUAGE);
    expect(detectLanguage()).toBe("en");
  });

  it("only accepts exact supported values from storage", () => {
    expect(isSupportedLanguage("pt-BR")).toBe(true);
    expect(isSupportedLanguage("pt")).toBe(false);
    expect(readStoredLanguage(memoryStorage({ [LANGUAGE_STORAGE_KEY]: "pt-BR" }))).toBe("pt-BR");
    expect(readStoredLanguage(memoryStorage({ [LANGUAGE_STORAGE_KEY]: "<script>" }))).toBeUndefined();
    expect(readStoredLanguage(memoryStorage())).toBeUndefined();
    expect(readStoredLanguage(undefined)).toBeUndefined();
  });

  it("survives storage that throws (privacy mode)", () => {
    expect(readStoredLanguage(throwingStorage)).toBeUndefined();
    expect(() => storeLanguage("en", throwingStorage)).not.toThrow();
  });
});

describe("i18n instance", () => {
  afterEach(() => {
    document.documentElement.lang = "en";
  });

  it("creates an instance that translates synchronously and falls back to English", () => {
    const pt = createI18n("pt-BR", { syncDocumentLanguage: false });
    expect(pt.isInitialized).toBe(true);
    expect(pt.t("landing.cta")).toBe("Entrar na garagem");
    expect(pt.t("explore.title", { vehicleId: "ae86-demo" })).toBe("Explorar ae86-demo");
    expect(currentLanguage(pt)).toBe("pt-BR");

    const english = createI18n("en", { syncDocumentLanguage: false });
    expect(english.t("landing.cta")).toBe("Enter the garage");
  });

  it("keeps <html lang> in sync with the active language", async () => {
    const instance = createI18n("pt-BR");
    expect(document.documentElement.lang).toBe("pt-BR");
    await instance.changeLanguage("en");
    expect(document.documentElement.lang).toBe("en");
    applyDocumentLanguage("fr");
    expect(document.documentElement.lang).toBe("en");
  });

  it("setLanguage persists only supported choices", async () => {
    const storage = memoryStorage();
    const instance = createI18n("en", { syncDocumentLanguage: false });
    await setLanguage(instance, "pt-BR", storage);
    expect(storage.data[LANGUAGE_STORAGE_KEY]).toBe("pt-BR");
    expect(currentLanguage(instance)).toBe("pt-BR");

    await setLanguage(instance, "fr", storage);
    expect(storage.data[LANGUAGE_STORAGE_KEY]).toBe("pt-BR");
    expect(currentLanguage(instance)).toBe("pt-BR");
  });
});

describe("language selector in the header", () => {
  beforeEach(async () => {
    window.localStorage.clear();
    await i18n.changeLanguage("en");
  });

  afterEach(async () => {
    window.localStorage.clear();
    await i18n.changeLanguage("en");
  });

  function renderApp(path = "/") {
    const router = createMemoryRouter(routes, { initialEntries: [path] });
    render(<RouterProvider router={router} />);
    return router;
  }

  it("the app singleton starts in English under jsdom (navigator en-US, nothing stored)", () => {
    expect(currentLanguage(i18n)).toBe("en");
    expect(document.documentElement.lang).toBe("en");
  });

  it("switches the whole UI to pt-BR, updates <html lang> and persists the choice", async () => {
    const user = userEvent.setup();
    renderApp("/");
    await screen.findByRole("heading", { level: 1, name: "Beyond the Bodywork" });

    const banner = screen.getByRole("banner");
    const select = within(banner).getByRole("combobox", { name: "Language" });
    expect(select).toHaveValue("en");

    await user.selectOptions(select, "pt-BR");

    expect(await screen.findByRole("heading", { level: 1, name: "Além da carroceria" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Entrar na garagem" })).toHaveAttribute("href", "/garage");
    expect(screen.getByRole("link", { name: "Pular para o conteúdo" })).toHaveAttribute("href", "#main");
    const nav = screen.getByRole("navigation", { name: "Principal" });
    expect(within(nav).getAllByRole("link").map((a) => a.textContent)).toEqual(["Garagem", "Sobre"]);
    expect(screen.getByRole("heading", { level: 2, name: "Créditos e licenças" })).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Idioma" })).toHaveValue("pt-BR");

    expect(document.documentElement.lang).toBe("pt-BR");
    expect(window.localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe("pt-BR");

    await user.selectOptions(screen.getByRole("combobox", { name: "Idioma" }), "en");
    expect(await screen.findByRole("heading", { level: 1, name: "Beyond the Bodywork" })).toBeInTheDocument();
    expect(document.documentElement.lang).toBe("en");
    expect(window.localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe("en");
  });

  it("options are shown in their own language", () => {
    renderApp("/about");
    const select = screen.getByRole("combobox", { name: "Language" });
    const options = within(select).getAllByRole("option");
    expect(options.map((o) => [o.getAttribute("value"), o.getAttribute("lang"), o.textContent])).toEqual([
      ["en", "en", "English"],
      ["pt-BR", "pt-BR", "Português (Brasil)"],
    ]);
  });

  it("translates interpolated titles", async () => {
    await i18n.changeLanguage("pt-BR");
    renderApp("/explore/ae86-demo");
    expect(await screen.findByRole("heading", { level: 1, name: "Explorar ae86-demo" })).toBeInTheDocument();
  });

  it("the pt-BR landing has no serious or critical axe violations", async () => {
    await i18n.changeLanguage("pt-BR");
    renderApp("/");
    await screen.findByRole("heading", { level: 1, name: "Além da carroceria" });
    const results = await axe.run(document.body, {
      resultTypes: ["violations"],
      rules: { "color-contrast": { enabled: false } },
    });
    const serious = results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
    expect(serious.map((v) => v.id)).toEqual([]);
  });
});
