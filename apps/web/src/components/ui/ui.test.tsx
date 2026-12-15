import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import type { ReactNode } from "react";
import { createMemoryRouter, MemoryRouter, RouterProvider } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { routes } from "../../routes.js";
import {
  Button,
  buttonClasses,
  effectiveStatus,
  Footer,
  FOOTER_CREDITS,
  formatSpecValue,
  Header,
  NavigationLink,
  safeExternalHref,
  SectionHeading,
  SpecList,
  SpecRow,
  StatusBadge,
} from "./index.js";

const UI_DIR = dirname(fileURLToPath(import.meta.url));
const ROOT = join(UI_DIR, "../../../../..");

/**
 * axe-core in jsdom. color-contrast is disabled because jsdom does not apply
 * the Tailwind CSS; contrast is verified by calculation in design/tokens.test.ts.
 */
async function seriousViolations(node: Element = document.body) {
  const results = await axe.run(node, {
    resultTypes: ["violations"],
    rules: { "color-contrast": { enabled: false } },
  });
  return results.violations
    .filter((v) => v.impact === "serious" || v.impact === "critical")
    .map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`);
}

function Icon() {
  return (
    <svg viewBox="0 0 10 10" width="16" height="16">
      <path d="M1 1 9 9" stroke="currentColor" />
    </svg>
  );
}

describe("Button", () => {
  it("defaults to a primary type=button and handles clicks", async () => {
    const onClick = vi.fn();
    render(<Button onClick={onClick}>Restore</Button>);
    const button = screen.getByRole("button", { name: "Restore" });
    expect(button).toHaveAttribute("type", "button");
    expect(button.className).toContain("bg-accent");
    await userEvent.setup().click(button);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("renders the outline variant and keeps the submit type when asked", () => {
    render(
      <Button variant="outline" type="submit">
        Send
      </Button>,
    );
    const button = screen.getByRole("button", { name: "Send" });
    expect(button).toHaveAttribute("type", "submit");
    expect(button.className).toContain("border-paper");
    expect(button.className).not.toContain("bg-accent");
  });

  it("icon variant takes its accessible name from the required label and hides the icon", () => {
    render(
      <Button variant="icon" label="Close panel">
        <Icon />
      </Button>,
    );
    const button = screen.getByRole("button", { name: "Close panel" });
    expect(button).toHaveAttribute("title", "Close panel");
    expect(button.querySelector("svg")?.closest("[aria-hidden='true']")).not.toBeNull();
    expect(button.className).toContain("size-11");
  });

  it("does not fire clicks when disabled and passes ARIA state through", async () => {
    const onClick = vi.fn();
    render(
      <Button variant="outline" disabled aria-pressed="false" onClick={onClick}>
        Isolate
      </Button>,
    );
    const button = screen.getByRole("button", { name: "Isolate" });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute("aria-pressed", "false");
    await userEvent.setup().click(button);
    expect(onClick).not.toHaveBeenCalled();
  });

  it("buttonClasses styles links like buttons and appends extra classes", () => {
    expect(buttonClasses("primary", "mt-10")).toMatch(/bg-accent.*mt-10$/);
    expect(buttonClasses("outline")).toContain("min-h-11");
  });
});

describe("NavigationLink", () => {
  it("announces the current page with aria-current and an underline", () => {
    render(
      <MemoryRouter initialEntries={["/garage"]}>
        <NavigationLink to="/garage">Garage</NavigationLink>
        <NavigationLink to="/about">About</NavigationLink>
      </MemoryRouter>,
    );
    const active = screen.getByRole("link", { name: "Garage" });
    expect(active).toHaveAttribute("aria-current", "page");
    expect(active.className).toContain("underline");
    expect(screen.getByRole("link", { name: "About" })).not.toHaveAttribute("aria-current");
  });
});

describe("Header", () => {
  it("has the skip link as first focusable element, the home logotype and the main navigation", async () => {
    render(
      <MemoryRouter>
        <Header />
        <main id="main" tabIndex={-1} />
      </MemoryRouter>,
    );
    const banner = screen.getByRole("banner");
    await userEvent.setup().tab();
    const skip = screen.getByRole("link", { name: "Skip to content" });
    expect(skip).toHaveFocus();
    expect(skip).toHaveAttribute("href", "#main");
    expect(within(banner).getByRole("link", { name: "INITIAL AUTO" })).toHaveAttribute("href", "/");
    const nav = screen.getByRole("navigation", { name: "Main" });
    expect(within(nav).getAllByRole("link").map((a) => a.textContent)).toEqual(["Garage", "About"]);
  });

  it("accepts translated labels and custom items", () => {
    render(
      <MemoryRouter>
        <Header
          skipLinkLabel="Pular para o conteúdo"
          navLabel="Principal"
          mainId="conteudo"
          navItems={[{ to: "/garage", label: "Garagem" }]}
        />
      </MemoryRouter>,
    );
    expect(screen.getByRole("link", { name: "Pular para o conteúdo" })).toHaveAttribute("href", "#conteudo");
    expect(screen.getByRole("navigation", { name: "Principal" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Garagem" })).toHaveAttribute("href", "/garage");
  });
});

describe("Footer", () => {
  it("is the contentinfo landmark with credits and the demonstration notice", () => {
    render(
      <MemoryRouter>
        <Footer />
      </MemoryRouter>,
    );
    const footer = screen.getByRole("contentinfo");
    expect(within(footer).getByRole("heading", { level: 2, name: "Credits and licenses" })).toBeInTheDocument();
    for (const credit of FOOTER_CREDITS) {
      expect(within(footer).getByText(credit.asset)).toBeInTheDocument();
      expect(within(footer).getByText(credit.detail)).toBeInTheDocument();
    }
    expect(within(footer).getByText(/demonstrative, not an exact replica/)).toBeInTheDocument();
    expect(within(footer).getByRole("link", { name: "About the project" })).toHaveAttribute("href", "/about");
  });

  it("summarizes licenses that are recorded in CREDITS.md", () => {
    const credits = readFileSync(join(ROOT, "CREDITS.md"), "utf8");
    for (const fact of ["MIT", "SIL Open Font License 1.1", "Archivo", "JetBrains Mono", "AE86 demonstration geometry", "Favicon"]) {
      expect(credits).toContain(fact);
    }
  });
});

describe("StatusBadge", () => {
  it("writes the status out instead of relying on color", () => {
    render(
      <>
        <StatusBadge status="unverified" />
        <StatusBadge status="verified" />
        <StatusBadge status="unverified" label="Não verificado" />
      </>,
    );
    expect(screen.getByText("Not verified")).toHaveAttribute("data-status", "unverified");
    expect(screen.getByText("Verified")).toHaveAttribute("data-status", "verified");
    expect(screen.getByText("Não verificado")).toBeInTheDocument();
  });
});

describe("SpecRow", () => {
  function renderRows(children: ReactNode) {
    return render(<SpecList>{children}</SpecList>);
  }

  it("renders label, formatted value, unit and 'Not verified' without a source", () => {
    renderRows(<SpecRow label="Displacement" value={1587} unit="cm³" status="unverified" />);
    expect(screen.getByRole("term")).toHaveTextContent("Displacement");
    const definition = screen.getByRole("definition");
    expect(definition).toHaveTextContent("1,587 cm³");
    expect(within(definition).getByText("Not verified")).toBeInTheDocument();
    expect(within(definition).getByText("No source cited")).toBeInTheDocument();
  });

  it("never shows 'verified' without a cited source", () => {
    renderRows(<SpecRow label="Weight" value={940} unit="kg" status="verified" />);
    expect(screen.getByText("Not verified")).toBeInTheDocument();
    expect(screen.queryByText("Verified")).toBeNull();
    expect(effectiveStatus("verified")).toBe("unverified");
    expect(effectiveStatus("verified", { label: "  " })).toBe("unverified");
    expect(effectiveStatus("verified", { label: "Manual" })).toBe("verified");
    expect(effectiveStatus("unverified", { label: "Manual" })).toBe("unverified");
  });

  it("shows 'Verified' with a linked source", () => {
    renderRows(
      <SpecRow
        label="Bore"
        value="81.0"
        unit="mm"
        status="verified"
        source={{ label: "Example service manual", href: "https://example.org/manual" }}
      />,
    );
    expect(screen.getByText("Verified")).toBeInTheDocument();
    const link = screen.getByRole("link", { name: "Example service manual" });
    expect(link).toHaveAttribute("href", "https://example.org/manual");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
  });

  it("renders unsafe source URLs as plain text", () => {
    renderRows(
      <SpecRow
        label="Stroke"
        value={77}
        unit="mm"
        status="verified"
        source={{ label: "Untrusted", href: "javascript:alert(1)" }}
      />,
    );
    expect(screen.getByText("Untrusted")).toBeInTheDocument();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("shows unknown values as a dash with an accessible 'Not available'", () => {
    renderRows(<SpecRow label="Torque" value={null} unit="N·m" status="unverified" />);
    const definition = screen.getByRole("definition");
    expect(within(definition).getByText("Not available")).toHaveClass("sr-only");
    expect(within(definition).getByText("—")).toHaveAttribute("aria-hidden", "true");
    expect(definition).not.toHaveTextContent("N·m");
  });

  it("formats numbers by locale and accepts translated labels", () => {
    renderRows(
      <SpecRow
        label="Cilindrada"
        value={1587}
        unit="cm³"
        status="unverified"
        locale="pt-BR"
        labels={{ unverified: "Não verificado", noSource: "Sem fonte citada" }}
      />,
    );
    expect(screen.getByRole("definition")).toHaveTextContent("1.587 cm³");
    expect(screen.getByText("Não verificado")).toBeInTheDocument();
    expect(screen.getByText("Sem fonte citada")).toBeInTheDocument();
  });
});

describe("spec helpers", () => {
  it.each([
    ["https://example.org/a?b=1", "https://example.org/a?b=1"],
    ["http://example.org/", "http://example.org/"],
    ["javascript:alert(1)", undefined],
    ["data:text/html,x", undefined],
    ["/relative/path", undefined],
    ["https://user:pass@example.org/", undefined],
    ["not a url", undefined],
    [undefined, undefined],
  ])("safeExternalHref(%s) = %s", (input, expected) => {
    expect(safeExternalHref(input)).toBe(expected);
  });

  it("formatSpecValue formats finite numbers and passes strings through", () => {
    expect(formatSpecValue(1587)).toBe("1,587");
    expect(formatSpecValue(1587, "pt-BR")).toBe("1.587");
    expect(formatSpecValue("4A-GE")).toBe("4A-GE");
    expect(formatSpecValue(Number.NaN)).toBe("");
  });
});

describe("SectionHeading", () => {
  it("renders the requested level with id, eyebrow and description", () => {
    render(
      <SectionHeading level={3} id="engine" eyebrow="01 · Engine" title="Four-stroke cycle" description="How it works." />,
    );
    const heading = screen.getByRole("heading", { level: 3, name: "Four-stroke cycle" });
    expect(heading).toHaveAttribute("id", "engine");
    expect(screen.getByText("01 · Engine")).toBeInTheDocument();
    expect(screen.getByText("How it works.")).toBeInTheDocument();
  });

  it("defaults to h2", () => {
    render(<SectionHeading title="History" />);
    expect(screen.getByRole("heading", { level: 2, name: "History" })).toBeInTheDocument();
  });
});

describe("design system rules", () => {
  it("base components use no shadows, gradients or glassmorphism", () => {
    const files = readdirSync(UI_DIR).filter((f) => /\.tsx?$/.test(f) && !f.includes(".test."));
    expect(files.length).toBeGreaterThanOrEqual(7);
    for (const file of files) {
      const code = readFileSync(join(UI_DIR, file), "utf8")
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/^\s*\/\/.*$/gm, "");
      expect(code, file).not.toMatch(/shadow|gradient|bg-linear|bg-radial|bg-conic|backdrop|blur/);
    }
  });
});

describe("accessibility (axe-core)", () => {
  it("composed components have no serious or critical violations", async () => {
    render(
      <MemoryRouter initialEntries={["/garage"]}>
        <Header />
        <main id="main" tabIndex={-1}>
          <h1>Vehicle</h1>
          <section aria-labelledby="specs">
            <SectionHeading id="specs" eyebrow="Data" title="Specifications" description="Every value cites a source." />
            <SpecList>
              <SpecRow label="Displacement" value={1587} unit="cm³" status="unverified" />
              <SpecRow
                label="Bore"
                value="81.0"
                unit="mm"
                status="verified"
                source={{ label: "Example manual", href: "https://example.org/" }}
              />
              <SpecRow label="Torque" value={null} status="unverified" />
            </SpecList>
          </section>
          <Button>Explore in 3D</Button>
          <Button variant="outline">Restore</Button>
          <Button variant="icon" label="Close">
            <Icon />
          </Button>
          <StatusBadge status="unverified" />
        </main>
        <Footer />
      </MemoryRouter>,
    );
    expect(await seriousViolations()).toEqual([]);
  });

  it("the landing route inside the app shell has no serious or critical violations", async () => {
    const router = createMemoryRouter(routes, { initialEntries: ["/"] });
    render(<RouterProvider router={router} />);
    await screen.findByRole("heading", { level: 1 });
    expect(await seriousViolations()).toEqual([]);
  });
});
