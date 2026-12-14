import { Link } from "react-router-dom";

/**
 * Error boundary for the route tree (e.g. a lazy chunk that failed to load).
 * Details are not shown to the user to avoid leaking internals.
 */
export function RouteError() {
  return (
    <main className="min-h-screen bg-ink px-6 py-10 text-paper">
      <title>Something went wrong · INITIAL AUTO</title>
      <h1 className="text-3xl font-bold">Something went wrong</h1>
      <p className="mt-4 text-muted">The page could not be loaded. Please try again.</p>
      <Link to="/" className="mt-6 inline-block text-accent underline">
        Back to home
      </Link>
    </main>
  );
}
