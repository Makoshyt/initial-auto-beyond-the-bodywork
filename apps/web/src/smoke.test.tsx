import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { WEB_APP_NAME } from "./index.js";

describe("web test environment (smoke)", () => {
  it("runs under jsdom", () => {
    expect(typeof window).toBe("object");
    expect(document.body).toBeInstanceOf(HTMLElement);
  });

  it("renders React and exposes jest-dom matchers", () => {
    render(
      <main>
        <h1>INITIAL AUTO</h1>
        <p data-testid="app">{WEB_APP_NAME}</p>
      </main>,
    );
    expect(screen.getByRole("heading", { name: "INITIAL AUTO" })).toBeInTheDocument();
    expect(screen.getByTestId("app")).toHaveTextContent("initial-auto-web");
  });

  it("cleans up the DOM between tests", () => {
    expect(document.body).toBeEmptyDOMElement();
  });
});
