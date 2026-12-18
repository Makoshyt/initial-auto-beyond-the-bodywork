import { describe, expect, it, vi } from "vitest";
import { detectWebGL } from "./webgl";

/* eslint-disable @typescript-eslint/no-explicit-any */
function fakeDocument(options: {
  hasApi?: boolean;
  contexts?: Record<string, unknown>;
  throws?: boolean;
}): { doc: Document; getContext: ReturnType<typeof vi.fn> } {
  const getContext = vi.fn((type: string) => {
    if (options.throws) throw new Error("blocked");
    return options.contexts?.[type] ?? null;
  });
  const win: any = {};
  if (options.hasApi !== false) win.WebGLRenderingContext = function WebGLRenderingContext() {};
  const doc = { defaultView: win, createElement: () => ({ getContext }) } as unknown as Document;
  return { doc, getContext };
}

function fakeGl() {
  const loseContext = vi.fn();
  return { gl: { getExtension: vi.fn(() => ({ loseContext })) }, loseContext };
}

describe("detectWebGL", () => {
  it("returns false without a document (SSR / workers)", () => {
    expect(detectWebGL(undefined)).toBe(false);
  });

  it("returns false in jsdom, which has no WebGL", () => {
    expect(detectWebGL(document)).toBe(false);
  });

  it("returns false when the WebGL API is missing", () => {
    const { doc, getContext } = fakeDocument({ hasApi: false });
    expect(detectWebGL(doc)).toBe(false);
    expect(getContext).not.toHaveBeenCalled();
  });

  it("returns false when no context can be created (disabled GPU, blocklisted driver)", () => {
    const { doc, getContext } = fakeDocument({ contexts: {} });
    expect(detectWebGL(doc)).toBe(false);
    expect(getContext).toHaveBeenCalledWith("webgl2");
    expect(getContext).toHaveBeenCalledWith("webgl");
  });

  it("returns false when getContext throws", () => {
    const { doc } = fakeDocument({ throws: true });
    expect(detectWebGL(doc)).toBe(false);
  });

  it("accepts WebGL2 and releases the probe context", () => {
    const { gl, loseContext } = fakeGl();
    const { doc, getContext } = fakeDocument({ contexts: { webgl2: gl } });
    expect(detectWebGL(doc)).toBe(true);
    expect(getContext).toHaveBeenCalledTimes(1);
    expect(loseContext).toHaveBeenCalledTimes(1);
  });

  it("falls back to WebGL1", () => {
    const { gl } = fakeGl();
    const { doc } = fakeDocument({ contexts: { webgl: gl } });
    expect(detectWebGL(doc)).toBe(true);
  });
});
