import { Link, useParams } from "react-router-dom";
import { isValidVehicleId } from "../vehicleId.js";
import { NotFoundPage } from "./NotFoundPage.js";

/**
 * 3D explorer route. The viewer (three.js) is added in a later task and will
 * be loaded on demand from this chunk only.
 */
export default function ExplorePage() {
  const { vehicleId } = useParams();
  if (!isValidVehicleId(vehicleId)) return <NotFoundPage />;

  return (
    <section aria-labelledby="explore-title" className="mx-auto max-w-4xl">
      <title>{`Explore ${vehicleId} · INITIAL AUTO`}</title>
      <p className="font-mono text-xs uppercase tracking-[0.3em] text-accent">Explorer</p>
      <h1 id="explore-title" className="mt-2 text-4xl font-black uppercase">
        Explore {vehicleId}
      </h1>
      <p className="mt-4 text-muted">Demonstration geometry — not an exact replica.</p>
      <Link
        to={`/garage/${encodeURIComponent(vehicleId)}`}
        className="mt-8 inline-block text-accent underline"
      >
        Back to the technical sheet
      </Link>
    </section>
  );
}
