/**
 * Setup for the "web" Vitest project (jsdom).
 * - Registers @testing-library/jest-dom matchers (toBeInTheDocument, ...).
 * - Unmounts rendered trees after each test (globals are disabled, so
 *   @testing-library/react cannot register its automatic cleanup).
 */
import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

afterEach(() => {
  cleanup();
});
