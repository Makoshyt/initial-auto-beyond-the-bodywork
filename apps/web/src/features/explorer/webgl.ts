/**
 * WebGL support detection (F9). No Three.js: creates a throwaway canvas and asks for a
 * WebGL2/WebGL context, releasing it right away. Environments without the WebGL API
 * (jsdom, very old browsers, disabled GPU) report `false` and the explorer shows the
 * non-WebGL experience instead of the 3D viewer.
 */
export function detectWebGL(doc: Document | undefined = typeof document === "undefined" ? undefined : document): boolean {
  const win = doc?.defaultView as (Window & { WebGLRenderingContext?: unknown }) | null | undefined;
  if (!doc || !win || typeof win.WebGLRenderingContext === "undefined") return false;
  try {
    const canvas = doc.createElement("canvas");
    const gl = (canvas.getContext("webgl2") ?? canvas.getContext("webgl")) as WebGLRenderingContext | null;
    if (!gl) return false;
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return true;
  } catch {
    return false;
  }
}
