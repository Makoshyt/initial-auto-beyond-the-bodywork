import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import "../../../i18n/index.js";
import { LazyViewer, ViewerLoading } from "./LazyViewer";

/* eslint-disable @typescript-eslint/no-explicit-any */
vi.mock("./Viewer", async () => {
  const React = await import("react");
  return {
    default: (props: any) => React.createElement("p", { "data-testid": "viewer" }, `viewer:${props.assetPath}`),
  };
});

const HERE = dirname(fileURLToPath(import.meta.url));

describe("LazyViewer", () => {
  it("has an accessible loading status", () => {
    render(<ViewerLoading />);
    expect(screen.getByRole("status")).toHaveTextContent("Loading the 3D viewer…");
  });

  it("loads the viewer chunk on demand and forwards the props", async () => {
    render(<LazyViewer assetPath="procedural:ae86-demo" />);
    expect(await screen.findByTestId("viewer")).toHaveTextContent("viewer:procedural:ae86-demo");
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("has no static import of three.js, React Three Fiber or drei", () => {
    const source = readFileSync(join(HERE, "LazyViewer.tsx"), "utf8");
    const staticImports = [...source.matchAll(/^import\s+(?!type\b)[^;]*?from\s+["']([^"']+)["']/gm)].map((m) => m[1]);
    expect(staticImports.length).toBeGreaterThan(0);
    for (const specifier of staticImports) {
      expect(specifier).not.toMatch(/^three($|\/)|^@react-three\//);
      expect(specifier).not.toMatch(/Viewer$|Scene$/);
    }
    expect(source).toMatch(/lazy\(\(\) => import\("\.\/Viewer"\)\)/);
  });
});
