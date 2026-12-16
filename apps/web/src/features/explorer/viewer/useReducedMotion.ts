import { useEffect, useState } from "react";
import { prefersReducedMotion, REDUCED_MOTION_QUERY } from "./quality";

/** Live `prefers-reduced-motion` preference (false when matchMedia is unavailable). */
export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() => prefersReducedMotion());

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    let query: MediaQueryList | undefined;
    try {
      query = window.matchMedia(REDUCED_MOTION_QUERY);
    } catch {
      return;
    }
    if (!query) return;
    const update = () => setReduced(Boolean(query?.matches));
    update();
    query.addEventListener?.("change", update);
    return () => query?.removeEventListener?.("change", update);
  }, []);

  return reduced;
}
