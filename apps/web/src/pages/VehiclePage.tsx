import { Link, useParams } from "react-router-dom";
import { isValidVehicleId } from "../vehicleId.js";
import { NotFoundPage } from "./NotFoundPage.js";

/** Vehicle page (technical sheet). Data is connected in a later task. */
export default function VehiclePage() {
  const { vehicleId } = useParams();
  if (!isValidVehicleId(vehicleId)) return <NotFoundPage />;

  return (
    <section aria-labelledby="vehicle-title" className="mx-auto max-w-4xl">
      <title>{`${vehicleId} · INITIAL AUTO`}</title>
      <p className="font-mono text-xs uppercase tracking-[0.3em] text-accent">Vehicle</p>
      <h1 id="vehicle-title" className="mt-2 text-4xl font-black uppercase">
        {vehicleId}
      </h1>
      <Link
        to={`/explore/${encodeURIComponent(vehicleId)}`}
        className="mt-8 inline-block text-accent underline"
      >
        Explore in 3D
      </Link>
    </section>
  );
}
