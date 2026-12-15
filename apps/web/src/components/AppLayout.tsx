import { Suspense } from "react";
import { useTranslation } from "react-i18next";
import { Outlet } from "react-router-dom";
// Side effect: initializes the i18next singleton (detection + <html lang>).
import "../i18n/index.js";
import { LanguageSwitcher } from "./LanguageSwitcher.js";
import { PageLoading } from "./PageLoading.js";
import { Footer, type FooterCredit } from "./ui/Footer.js";
import { Header } from "./ui/Header.js";

const CREDIT_KEYS = ["code", "logo", "fonts", "geometry"] as const;

/** Application shell: header (skip link, navigation, language selector), lazy page outlet and footer with credits. */
export function AppLayout() {
  const { t } = useTranslation();
  const credits: FooterCredit[] = CREDIT_KEYS.map((key) => ({
    asset: t(`footer.credits.${key}.asset`),
    detail: t(`footer.credits.${key}.detail`),
  }));

  return (
    <div className="flex min-h-screen flex-col bg-ink text-paper">
      <Header
        mainId="main"
        skipLinkLabel={t("header.skipLink")}
        navLabel={t("header.navLabel")}
        homeLabel={t("header.home")}
        navItems={[
          { to: "/garage", label: t("header.nav.garage") },
          { to: "/about", label: t("header.nav.about") },
        ]}
        actions={<LanguageSwitcher />}
      />
      <main id="main" tabIndex={-1} className="flex-1 px-margin py-10 focus:outline-none">
        <Suspense fallback={<PageLoading />}>
          <Outlet />
        </Suspense>
      </main>
      <Footer
        credits={credits}
        creditsHeading={t("footer.creditsHeading")}
        demoNotice={t("footer.demoNotice")}
        aboutLabel={t("footer.about")}
      />
    </div>
  );
}
