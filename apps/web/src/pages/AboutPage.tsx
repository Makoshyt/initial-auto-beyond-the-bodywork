/** About the project. */
export default function AboutPage() {
  return (
    <section aria-labelledby="about-title" className="mx-auto max-w-3xl">
      <title>About · INITIAL AUTO</title>
      <h1 id="about-title" className="text-4xl font-black uppercase">
        About
      </h1>
      <p className="mt-4 text-muted">
        INITIAL AUTO is an open source (MIT) educational platform. Vehicles are described by the
        open INITIAL Vehicle Format (IVF). Technical data stays unverified until a human review
        cites a source, and 3D geometry is demonstrative, not an exact replica.
      </p>
    </section>
  );
}
