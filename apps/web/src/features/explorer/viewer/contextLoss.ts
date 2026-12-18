/**
 * WebGL context loss/restoration watcher (F9, F13). Framework-free so it can be tested
 * in jsdom by dispatching events on a plain element.
 *
 * `webglcontextlost` is `preventDefault()`-ed: without it the browser never fires
 * `webglcontextrestored`, and the viewer could only recover by remounting the canvas.
 */

export interface ContextLossHandlers {
  onLost?: (() => void) | undefined;
  onRestored?: (() => void) | undefined;
}

export const CONTEXT_LOST_EVENT = "webglcontextlost";
export const CONTEXT_RESTORED_EVENT = "webglcontextrestored";

/** Listens for context loss/restoration on the canvas; returns the cleanup (idempotent). */
export function watchContextLoss(target: EventTarget, handlers: ContextLossHandlers): () => void {
  let active = true;
  const lost = (event: Event) => {
    event.preventDefault();
    if (active) handlers.onLost?.();
  };
  const restored = () => {
    if (active) handlers.onRestored?.();
  };
  target.addEventListener(CONTEXT_LOST_EVENT, lost);
  target.addEventListener(CONTEXT_RESTORED_EVENT, restored);
  return () => {
    if (!active) return;
    active = false;
    target.removeEventListener(CONTEXT_LOST_EVENT, lost);
    target.removeEventListener(CONTEXT_RESTORED_EVENT, restored);
  };
}
