import { Suspense } from "react";
import { Outlet } from "react-router-dom";
import { PageLoading } from "./PageLoading.js";
import { Footer } from "./ui/Footer.js";
import { Header } from "./ui/Header.js";

/** Application shell: header (skip link + minimal navigation), lazy page outlet and footer with credits. */
export function AppLayout() {
  return (
    <div className="flex min-h-screen flex-col bg-ink text-paper">
      <Header mainId="main" />
      <main id="main" tabIndex={-1} className="flex-1 px-margin py-10 focus:outline-none">
        <Suspense fallback={<PageLoading />}>
          <Outlet />
        </Suspense>
      </main>
      <Footer />
    </div>
  );
}
