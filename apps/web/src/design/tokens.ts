/**
 * Design tokens mirrored from src/styles.css (@theme) for use in TypeScript
 * (e.g. Three.js materials, canvas overlays) and for contrast verification.
 * Pure module: no DOM and no three.js, safe for the landing chunk.
 */

export const palette = {
  carbon: "#0a0a0a",
  graphite: "#141414",
  editorial: "#f4f4f0",
  signal: "#e32636",
  signalBright: "#ff4d5a",
  metal: "#8a8f98",
  hairline: "#2b2b2b",
} as const;

export type PaletteName = keyof typeof palette;

/** Semantic roles used by components (same mapping as the CSS aliases). */
export const roles = {
  ink: "carbon",
  panel: "graphite",
  paper: "editorial",
  muted: "metal",
  accent: "signalBright",
  focus: "signalBright",
} as const satisfies Record<string, PaletteName>;

/** Motion durations in milliseconds (zeroed by prefers-reduced-motion in CSS). */
export const durations = {
  instant: 80,
  fast: 160,
  base: 240,
  slow: 420,
  cinematic: 900,
} as const;

export const GRID_COLUMNS = 12;

/** WCAG 2.2 thresholds. */
export const WCAG = {
  /** 1.4.3 normal text, AA. */
  AA: 4.5,
  /** 1.4.3 large text (≥24px, or ≥18.66px bold), AA. */
  AA_LARGE: 3,
  /** 1.4.6 normal text, AAA. */
  AAA: 7,
  /** 1.4.11 non-text contrast (UI components, focus indicators). */
  NON_TEXT: 3,
} as const;

export type ContrastLevel = "AAA" | "AA" | "AA_LARGE" | "FAIL";

function parseHex(hex: string): [number, number, number] {
  const match = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!match?.[1]) {
    throw new Error(`Invalid hex color: ${hex}`);
  }
  const value = Number.parseInt(match[1], 16);
  return [(value >> 16) & 0xff, (value >> 8) & 0xff, value & 0xff];
}

function linearize(channel8bit: number): number {
  const c = channel8bit / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

/** Relative luminance (WCAG 2.x definition, sRGB). */
export function relativeLuminance(hex: string): number {
  const [r, g, b] = parseHex(hex);
  return 0.2126 * linearize(r) + 0.7152 * linearize(g) + 0.0722 * linearize(b);
}

/** Contrast ratio between two colors, from 1 to 21. Order does not matter. */
export function contrastRatio(a: string, b: string): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  const [hi, lo] = la >= lb ? [la, lb] : [lb, la];
  return (hi + 0.05) / (lo + 0.05);
}

export function contrastLevel(ratio: number): ContrastLevel {
  if (ratio >= WCAG.AAA) return "AAA";
  if (ratio >= WCAG.AA) return "AA";
  if (ratio >= WCAG.AA_LARGE) return "AA_LARGE";
  return "FAIL";
}

export interface ContrastPair {
  foreground: PaletteName;
  background: PaletteName;
  /** Minimum level this pair is approved for in the design system. */
  approvedFor: ContrastLevel;
  usage: string;
}

/**
 * Approved (and explicitly forbidden) pairs. Documented in
 * docs/pt-BR/03-design-system.md with the computed ratio.
 */
export const contrastPairs: readonly ContrastPair[] = [
  { foreground: "editorial", background: "carbon", approvedFor: "AAA", usage: "body text" },
  { foreground: "editorial", background: "graphite", approvedFor: "AAA", usage: "text on panels" },
  { foreground: "metal", background: "carbon", approvedFor: "AA", usage: "secondary text" },
  { foreground: "metal", background: "graphite", approvedFor: "AA", usage: "secondary text on panels" },
  { foreground: "signalBright", background: "carbon", approvedFor: "AA", usage: "accent text, links, focus ring" },
  { foreground: "signalBright", background: "graphite", approvedFor: "AA", usage: "accent text on panels" },
  { foreground: "carbon", background: "signalBright", approvedFor: "AA", usage: "primary button label" },
  { foreground: "carbon", background: "editorial", approvedFor: "AAA", usage: "skip link, inverted blocks" },
  { foreground: "signal", background: "carbon", approvedFor: "AA_LARGE", usage: "large display type, fills, borders" },
  { foreground: "signal", background: "graphite", approvedFor: "AA_LARGE", usage: "large display type on panels" },
  { foreground: "editorial", background: "signal", approvedFor: "AA_LARGE", usage: "large label on brand fill" },
  { foreground: "metal", background: "editorial", approvedFor: "FAIL", usage: "forbidden" },
];
