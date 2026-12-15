import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { HeroIllustration } from "../components/hero/HeroIllustration.js";
import { buttonClasses } from "../components/ui/Button.js";
import { SectionHeading } from "../components/ui/SectionHeading.js";

/**
 * Landing page (route "/").
 *
 * Static HTML/CSS + inline SVG only: no WebGL and no three.js import (a test walks
 * this module's import graph), so the largest contentful paint never depends on the
 * 3D viewer. The hero text is never animated (no LCP delay).
 *
 * Micro-interactions animate only transform/opacity and every motion class is
 * behind the `motion-safe:` variant, so prefers-reduced-motion disables them.
 * The footer (credits, demonstration notice) comes from AppLayout.
 */

/** Highlights of "Inside the machine": qualitative features, never numbers or metrics. */
export const MACHINE_HIGHLIGHTS = ["exploded", "cycle", "parts", "sources"] as const;

/** Points of the open format / open source section. */
export const IVF_POINTS = ["declarative", "safe", "open"] as const;

/** Excerpt of the real example manifest (packages/ivf-examples/ae86-demo/vehicle.ivf.json). */
export const IVF_SNIPPET = `{
  "ivfVersion": "0.1",
  "id": "ae86-demo",
  "specs": [
    { "key": "engine.code", "value": "4A-GE", "status": "unverified" }
  ],
  "systems": [ … ],
  "components": [ … ]
}`;

/** Card lift on hover/focus: transform only, motion-safe only. */
const CARD_MOTION =
  "motion-safe:transition-transform motion-safe:duration-(--duration-base) motion-safe:ease-(--ease-editorial) motion-safe:hover:-translate-y-1 motion-safe:focus-within:-translate-y-1";

/** Arrow nudge inside links: transform only, motion-safe only. */
const ARROW_MOTION =
  "inline-block motion-safe:transition-transform motion-safe:duration-(--duration-fast) motion-safe:ease-(--ease-editorial) motion-safe:group-hover:translate-x-1 motion-safe:group-focus-visible:translate-x-1";

export default function LandingPage() {
  const { t } = useTranslation();
  return (
    <div className="mx-auto max-w-(--container-editorial)">
      <title>{t("landing.documentTitle")}</title>

      {/* Hero */}
      <section aria-labelledby="landing-title" className="pb-section pt-6">
        <p className="type-eyebrow text-accent">{t("landing.eyebrow")}</p>
        <h1 id="landing-title" className="type-hero mt-4 text-balance">
          {t("landing.title")}
        </h1>
        <p className="mt-6 max-w-(--container-measure) text-lead text-muted">{t("landing.lead")}</p>
        <div className="mt-10 flex flex-wrap items-center gap-4">
          <Link to="/garage" className={buttonClasses("primary", "group")}>
            {t("landing.cta")}
            <span aria-hidden="true" className={ARROW_MOTION}>
              →
            </span>
          </Link>
          <a href="#landing-ivf" className={buttonClasses("outline")}>
            {t("landing.secondaryCta")}
          </a>
        </div>
        <figure className="mt-16">
          <HeroIllustration className="block h-auto w-full" />
          <figcaption className="type-data mt-4 text-muted">{t("landing.hero.caption")}</figcaption>
        </figure>
      </section>

      {/* Inside the machine */}
      <section aria-labelledby="landing-machine" className="pb-section">
        <SectionHeading
          id="landing-machine"
          eyebrow={t("landing.machine.eyebrow")}
          title={t("landing.machine.title")}
          description={t("landing.machine.lead")}
        />
        <ul className="mt-block grid gap-gutter sm:grid-cols-2 lg:grid-cols-4" role="list">
          {MACHINE_HIGHLIGHTS.map((key, index) => (
            <li
              key={key}
              data-testid={`machine-${key}`}
              className={`border-t border-accent bg-panel p-6 ${CARD_MOTION}`}
            >
              <p className="type-data text-muted" aria-hidden="true">
                {String(index + 1).padStart(2, "0")}
              </p>
              <h3 className="mt-3 text-title font-bold text-paper">{t(`landing.machine.items.${key}.title`)}</h3>
              <p className="mt-3 text-muted">{t(`landing.machine.items.${key}.body`)}</p>
            </li>
          ))}
        </ul>
        <p className="type-data mt-6 text-muted">{t("landing.machine.notice")}</p>
      </section>

      {/* Open format / open source */}
      <section aria-labelledby="landing-ivf" className="pb-section">
        <SectionHeading
          id="landing-ivf"
          eyebrow={t("landing.ivf.eyebrow")}
          title={t("landing.ivf.title")}
          description={t("landing.ivf.lead")}
        />
        <div className="mt-block grid gap-gutter lg:grid-cols-2">
          <ul className="grid gap-6" role="list">
            {IVF_POINTS.map((key) => (
              <li key={key} data-testid={`ivf-${key}`} className="border-l border-hairline pl-6">
                <h3 className="text-lead font-bold text-paper">{t(`landing.ivf.points.${key}.title`)}</h3>
                <p className="mt-2 text-muted">{t(`landing.ivf.points.${key}.body`)}</p>
              </li>
            ))}
          </ul>
          <figure className="min-w-0">
            <pre
              tabIndex={0}
              className="type-data overflow-x-auto border border-hairline bg-panel p-6 text-paper"
              translate="no"
            >
              <code>{IVF_SNIPPET}</code>
            </pre>
            <figcaption className="type-data mt-3 text-muted">{t("landing.ivf.snippetCaption")}</figcaption>
          </figure>
        </div>
        <p className="mt-block">
          <Link
            to="/about"
            className="group inline-flex min-h-11 items-center gap-2 rounded-sm text-paper underline underline-offset-4 hover:text-accent"
          >
            {t("landing.ivf.cta")}
            <span aria-hidden="true" className={ARROW_MOTION}>
              →
            </span>
          </Link>
        </p>
      </section>
    </div>
  );
}
