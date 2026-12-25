/**
 * Setup for the "web" Vitest project (jsdom).
 * - Registers @testing-library/jest-dom matchers (toBeInTheDocument, ...).
 * - Unmounts rendered trees after each test (globals are disabled, so
 *   @testing-library/react cannot register its automatic cleanup).
 * - Gives `findBy*`/`waitFor` 5 s instead of 1 s: the first render of a lazy route in each
 *   file also transforms and imports its chunk, which takes longer than 1 s on a busy machine.
 *   It stays below `testTimeout`, so a missing element still fails with the DOM output.
 */
import "@testing-library/jest-dom/vitest";
import { cleanup, configure } from "@testing-library/react";
import { afterEach } from "vitest";

configure({ asyncUtilTimeout: 5_000 });

afterEach(() => {
  cleanup();
});
