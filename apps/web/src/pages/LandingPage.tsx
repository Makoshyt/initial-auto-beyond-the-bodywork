import { Link } from "react-router-dom";

/**
 * Landing page. Static HTML/CSS only: no WebGL and no three.js import, so the
 * largest contentful paint never depends on the 3D viewer.
 */
export default function LandingPage() {
  return (
    <section aria-labelledby="landing-title" className="mx-auto max-w-4xl py-16">
      <title>INITIAL AUTO — Beyond the Bodywork</title>
      <p className="font-mono text-xs uppercase tracking-[0.3em] text-accent">INITIAL AUTO</p>
      <h1 id="landing-title" className="mt-4 text-5xl font-black uppercase leading-none md:text-7xl">
        Beyond the Bodywork
      </h1>
      <p className="mt-6 max-w-2xl text-lg text-muted">
        Explore vehicles in 3D, open their components, take engines apart in an exploded view and
        understand how they work.
      </p>
      <Link
        to="/garage"
        className="mt-10 inline-block rounded bg-accent px-6 py-3 font-bold uppercase tracking-widest text-ink hover:bg-paper focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-paper"
      >
        Enter the garage
      </Link>
    </section>
  );
}
