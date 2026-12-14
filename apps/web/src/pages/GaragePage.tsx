/** Virtual garage. The vehicle collection is connected in a later task. */
export default function GaragePage() {
  return (
    <section aria-labelledby="garage-title" className="mx-auto max-w-4xl">
      <title>Garage · INITIAL AUTO</title>
      <h1 id="garage-title" className="text-4xl font-black uppercase">
        Garage
      </h1>
      <p className="mt-4 text-muted">
        The collection lists only vehicles with a validated IVF package.
      </p>
    </section>
  );
}
