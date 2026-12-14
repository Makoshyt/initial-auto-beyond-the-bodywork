/** Fallback shown while a lazy page chunk is downloading. */
export function PageLoading() {
  return (
    <p role="status" className="font-mono text-sm text-muted">
      Loading…
    </p>
  );
}
