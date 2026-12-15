import { useId } from "react";
import { useTranslation } from "react-i18next";
import { palette } from "../../design/tokens.js";
import { cx } from "../ui/cx.js";

/**
 * Hero art of the landing page: original vector line drawing of the demonstration
 * vehicle (AE86 demo) in side silhouette with technical lines.
 *
 * - Inline SVG (critical path): no extra request, no WebGL, no three.js, no fonts.
 * - Fixed intrinsic size (width/height + viewBox + aspect-ratio) so layout is reserved
 *   before paint: zero layout shift (CLS).
 * - No <text>: labels are localized HTML; the drawing shows no numeric dimensions,
 *   so it never presents unverified measurements as data.
 * - Proportions are illustrative (demonstration geometry, not an exact replica).
 */

export const HERO_WIDTH = 1200;
export const HERO_HEIGHT = 480;
export const HERO_VIEWBOX = `0 0 ${HERO_WIDTH} ${HERO_HEIGHT}`;
/** Same ratio as HERO_WIDTH / HERO_HEIGHT (1200 / 480 = 5 / 2); literal so Tailwind can scan it. */
export const HERO_ASPECT_CLASS = "aspect-[5/2]";

/** Ground line (y) and wheel geometry, in viewBox units. Car faces left. */
export const HERO_GROUND_Y = 400;
export const HERO_WHEEL_RADIUS = 66;
export const HERO_WHEELS = [
  { id: "front", cx: 290, cy: HERO_GROUND_Y - HERO_WHEEL_RADIUS },
  { id: "rear", cx: 861, cy: HERO_GROUND_Y - HERO_WHEEL_RADIUS },
] as const;

/** Body side silhouette, wheel arches cut around both wheels. */
export const HERO_BODY_PATH =
  "M108 340L100 300L104 262L118 226L250 214L455 190L590 92L640 84L880 86L1040 160L1092 178L1100 230" +
  "L1098 300L1088 344L944 344A84 84 0 1 0 778 344L373 344A84 84 0 1 0 207 344Z";

/** Side glass (greenhouse) and pillars. */
export const HERO_GLASS_PATH = "M484 184L596 102L870 102L992 166Z";

/** Door cut lines, B-pillar, beltline and sill. */
export const HERO_PANEL_LINES =
  "M466 194L466 338M742 102L742 338M455 190L1040 162M216 334L770 334M112 262L250 252";

/** Front engine bay outline (where the educational engine lives). */
export const HERO_ENGINE_BAY = { x: 132, y: 226, width: 300, height: 92 } as const;

const COLORS = {
  body: palette.graphite,
  line: palette.editorial,
  technical: palette.metal,
  grid: palette.hairline,
  accent: palette.signal,
  tire: palette.carbon,
} as const;

export interface HeroIllustrationProps {
  className?: string;
}

export function HeroIllustration({ className }: HeroIllustrationProps) {
  const { t } = useTranslation();
  const uid = useId();
  const titleId = `${uid}-hero-title`;
  const descId = `${uid}-hero-desc`;
  const [front, rear] = HERO_WHEELS;

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={HERO_VIEWBOX}
      width={HERO_WIDTH}
      height={HERO_HEIGHT}
      role="img"
      aria-labelledby={titleId}
      aria-describedby={descId}
      className={cx(HERO_ASPECT_CLASS, "h-auto max-w-full", className)}
      fill="none"
      strokeLinejoin="round"
      strokeLinecap="round"
      data-testid="hero-illustration"
    >
      <title id={titleId}>{t("landing.hero.title")}</title>
      <desc id={descId}>{t("landing.hero.description")}</desc>

      {/* Technical grid and reference lines. */}
      <g stroke={COLORS.grid} strokeWidth={1} vectorEffect="non-scaling-stroke">
        <path d="M0 84L1200 84M0 190L1200 190M0 334L1200 334" strokeDasharray="4 8" vectorEffect="non-scaling-stroke" />
        <path d="M100 40L100 460M1100 40L1100 460" vectorEffect="non-scaling-stroke" />
      </g>

      {/* Ground line. */}
      <path d={`M40 ${HERO_GROUND_Y}L1160 ${HERO_GROUND_Y}`} stroke={COLORS.technical} strokeWidth={1.5} vectorEffect="non-scaling-stroke" />

      {/* Body. */}
      <path d={HERO_BODY_PATH} fill={COLORS.body} stroke={COLORS.line} strokeWidth={3} />
      <path d={HERO_GLASS_PATH} fill={COLORS.tire} stroke={COLORS.line} strokeWidth={2} />
      <path d={HERO_PANEL_LINES} stroke={COLORS.technical} strokeWidth={1.5} />

      {/* Engine bay outline and signal accent stripe. */}
      <rect
        x={HERO_ENGINE_BAY.x}
        y={HERO_ENGINE_BAY.y}
        width={HERO_ENGINE_BAY.width}
        height={HERO_ENGINE_BAY.height}
        stroke={COLORS.accent}
        strokeWidth={1.5}
        strokeDasharray="6 6"
        vectorEffect="non-scaling-stroke"
      />
      <path d="M104 286L1098 270" stroke={COLORS.accent} strokeWidth={3} />

      {/* Wheels with centerlines. */}
      {HERO_WHEELS.map((wheel) => (
        <g key={wheel.id}>
          <circle cx={wheel.cx} cy={wheel.cy} r={HERO_WHEEL_RADIUS} fill={COLORS.tire} stroke={COLORS.line} strokeWidth={3} />
          <circle cx={wheel.cx} cy={wheel.cy} r={40} stroke={COLORS.technical} strokeWidth={2} />
          <circle cx={wheel.cx} cy={wheel.cy} r={8} fill={COLORS.accent} />
          <path
            d={`M${wheel.cx} ${wheel.cy - 100}L${wheel.cx} ${HERO_GROUND_Y + 56}M${wheel.cx - 90} ${wheel.cy}L${wheel.cx + 90} ${wheel.cy}`}
            stroke={COLORS.technical}
            strokeWidth={1}
            strokeDasharray="10 4 2 4"
            vectorEffect="non-scaling-stroke"
          />
        </g>
      ))}

      {/* Dimension lines (wheelbase and overall length), intentionally without numbers. */}
      <g stroke={COLORS.technical} strokeWidth={1} vectorEffect="non-scaling-stroke">
        <path
          d={`M${front.cx} 436L${rear.cx} 436M${front.cx} 428L${front.cx} 444M${rear.cx} 428L${rear.cx} 444`}
          vectorEffect="non-scaling-stroke"
        />
        <path d="M100 456L1100 456M100 448L100 464M1100 448L1100 464" vectorEffect="non-scaling-stroke" />
      </g>
    </svg>
  );
}
