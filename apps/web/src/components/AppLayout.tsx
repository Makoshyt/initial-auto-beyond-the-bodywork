import { Suspense } from "react";
import { Link, NavLink, Outlet } from "react-router-dom";
import { PageLoading } from "./PageLoading.js";

const navLinkClass = ({ isActive }: { isActive: boolean }) =>
  [
    "rounded px-2 py-1 text-sm uppercase tracking-widest focus-visible:outline-2 focus-visible:outline-accent",
    isActive ? "text-accent" : "text-paper hover:text-accent",
  ].join(" ");

/** Application shell: skip link, minimal navigation, lazy page outlet and footer. */
export function AppLayout() {
  return (
    <div className="flex min-h-screen flex-col bg-ink text-paper">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded focus:bg-paper focus:px-3 focus:py-2 focus:text-ink"
      >
        Skip to content
      </a>
      <header className="flex items-center justify-between px-6 py-4">
        <Link to="/" className="inline-flex rounded p-1">
          {/* Wordmark from public/logo.svg (original, see CREDITS.md); alt gives the link its name. */}
          <img src="/logo.svg" alt="INITIAL AUTO" width={157} height={18} className="block h-[18px] w-auto" />
        </Link>
        <nav aria-label="Main">
          <ul className="flex gap-4">
            <li>
              <NavLink to="/garage" className={navLinkClass}>
                Garage
              </NavLink>
            </li>
            <li>
              <NavLink to="/about" className={navLinkClass}>
                About
              </NavLink>
            </li>
          </ul>
        </nav>
      </header>
      <main id="main" tabIndex={-1} className="flex-1 px-6 py-10 focus:outline-none">
        <Suspense fallback={<PageLoading />}>
          <Outlet />
        </Suspense>
      </main>
      <footer className="px-6 py-6 text-xs text-muted">
        Open source (MIT). Vehicle geometry is demonstrative, not an exact replica.
      </footer>
    </div>
  );
}
