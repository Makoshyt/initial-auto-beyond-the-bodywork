/**
 * React hooks for selection input (no Three.js):
 * - `useFineHover`: live "(hover: hover) and (pointer: fine)" media query — hover
 *   feedback exists only on mouse/trackpad devices, never on touch.
 * - `useEscapeClearsSelection`: Esc anywhere on the page clears the selection while
 *   the explorer is mounted.
 */
import { useEffect, useRef, useState } from "react";
import { FINE_HOVER_QUERY, isClearSelectionKey, supportsFineHover } from "./selection";

export function useFineHover(): boolean {
  const [fine, setFine] = useState(() => supportsFineHover());

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    let query: MediaQueryList | undefined;
    try {
      query = window.matchMedia(FINE_HOVER_QUERY);
    } catch {
      return;
    }
    if (!query) return;
    const update = () => setFine(Boolean(query?.matches));
    update();
    query.addEventListener?.("change", update);
    return () => query?.removeEventListener?.("change", update);
  }, []);

  return fine;
}

export function useEscapeClearsSelection(clear: () => void, enabled = true): void {
  const callback = useRef(clear);
  useEffect(() => {
    callback.current = clear;
  }, [clear]);

  useEffect(() => {
    if (!enabled || typeof window === "undefined") return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (isClearSelectionKey(event)) callback.current();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [enabled]);
}
