import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { NavigationLink } from "./NavigationLink.js";

export interface NavItem {
  to: string;
  label: string;
}

export const DEFAULT_NAV_ITEMS: readonly NavItem[] = [
  { to: "/garage", label: "Garage" },
  { to: "/about", label: "About" },
];

export interface HeaderProps {
  navItems?: readonly NavItem[];
  /** id of the main content element targeted by the skip link. */
  mainId?: string;
  skipLinkLabel?: string;
  navLabel?: string;
  homeLabel?: string;
  /** Extra controls after the navigation (e.g. the language selector). */
  actions?: ReactNode;
}

/**
 * Minimal header: skip link (first focusable element), logotype linking home
 * and the main navigation. Texts are props so the i18n layer can translate them.
 */
export function Header({
  navItems = DEFAULT_NAV_ITEMS,
  mainId = "main",
  skipLinkLabel = "Skip to content",
  navLabel = "Main",
  homeLabel = "INITIAL AUTO",
  actions,
}: HeaderProps) {
  return (
    <header className="flex items-center justify-between gap-4 border-b border-hairline px-margin py-3">
      <a
        href={`#${mainId}`}
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-sm focus:bg-paper focus:px-3 focus:py-2 focus:text-ink"
      >
        {skipLinkLabel}
      </a>
      <Link to="/" className="inline-flex min-h-11 items-center rounded-sm p-1">
        {/* Original wordmark (public/logo.svg, see CREDITS.md); alt gives the link its name. */}
        <img src="/logo.svg" alt={homeLabel} width={157} height={18} className="block h-[18px] w-auto" />
      </Link>
      <div className="flex items-center gap-2 sm:gap-4">
        <nav aria-label={navLabel}>
          <ul className="flex gap-2 sm:gap-4">
            {navItems.map((item) => (
              <li key={item.to}>
                <NavigationLink to={item.to}>{item.label}</NavigationLink>
              </li>
            ))}
          </ul>
        </nav>
        {actions}
      </div>
    </header>
  );
}
