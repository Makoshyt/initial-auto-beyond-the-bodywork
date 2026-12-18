import { describe, expect, it, vi } from "vitest";
import { CONTEXT_LOST_EVENT, CONTEXT_RESTORED_EVENT, watchContextLoss } from "./contextLoss";

const lost = () => new Event(CONTEXT_LOST_EVENT, { cancelable: true });
const restored = () => new Event(CONTEXT_RESTORED_EVENT);

describe("watchContextLoss", () => {
  it("reports loss and restoration on the canvas", () => {
    const canvas = document.createElement("canvas");
    const onLost = vi.fn();
    const onRestored = vi.fn();
    const stop = watchContextLoss(canvas, { onLost, onRestored });

    canvas.dispatchEvent(lost());
    expect(onLost).toHaveBeenCalledTimes(1);
    expect(onRestored).not.toHaveBeenCalled();
    canvas.dispatchEvent(restored());
    expect(onRestored).toHaveBeenCalledTimes(1);
    stop();
  });

  it("prevents the default of the loss event so the browser can restore the context", () => {
    const canvas = document.createElement("canvas");
    const stop = watchContextLoss(canvas, {});
    const event = lost();
    canvas.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    stop();
  });

  it("stops listening after cleanup (idempotent)", () => {
    const canvas = document.createElement("canvas");
    const onLost = vi.fn();
    const onRestored = vi.fn();
    const stop = watchContextLoss(canvas, { onLost, onRestored });
    stop();
    stop();
    canvas.dispatchEvent(lost());
    canvas.dispatchEvent(restored());
    expect(onLost).not.toHaveBeenCalled();
    expect(onRestored).not.toHaveBeenCalled();
  });
});
