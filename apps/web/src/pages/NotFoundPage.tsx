import { Link } from "react-router-dom";

/** 404 page: unknown routes and invalid vehicle ids. Kept in the main chunk (tiny). */
export function NotFoundPage() {
  return (
    <section aria-labelledby="not-found-title" className="mx-auto max-w-3xl">
      <title>Page not found · INITIAL AUTO</title>
      <p className="font-mono text-xs uppercase tracking-[0.3em] text-accent">404</p>
      <h1 id="not-found-title" className="mt-2 text-4xl font-black uppercase">
        Page not found
      </h1>
      <p className="mt-4 text-muted">The page you are looking for does not exist.</p>
      <Link to="/" className="mt-8 inline-block text-accent underline">
        Back to home
      </Link>
    </section>
  );
}
