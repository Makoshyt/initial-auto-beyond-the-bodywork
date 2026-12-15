import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { HeroIllustration } from "../components/hero/HeroIllustration.js";
import { buttonClasses } from "../components/ui/Button.js";

/**
 * Landing page. Static HTML/CSS + inline SVG only: no WebGL and no three.js import,
 * so the largest contentful paint never depends on the 3D viewer.
 */
export default function LandingPage() {
  const { t } = useTranslation();
  return (
    <section aria-labelledby="landing-title" className="mx-auto max-w-6xl py-16">
      <title>{t("landing.documentTitle")}</title>
      <p className="type-eyebrow text-accent">{t("landing.eyebrow")}</p>
      <h1 id="landing-title" className="type-display mt-4">
        {t("landing.title")}
      </h1>
      <p className="mt-6 max-w-(--container-measure) text-lead text-muted">{t("landing.lead")}</p>
      <Link to="/garage" className={buttonClasses("primary", "mt-10")}>
        {t("landing.cta")}
      </Link>
      <figure className="mt-16">
        <HeroIllustration className="block h-auto w-full" />
        <figcaption className="type-data mt-4 text-muted">{t("landing.hero.caption")}</figcaption>
      </figure>
    </section>
  );
}
