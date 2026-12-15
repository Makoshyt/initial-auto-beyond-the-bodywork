import { Link } from "react-router-dom";

export interface FooterCredit {
  /** What the credit is for (e.g. "Logotype and favicon"). */
  asset: string;
  /** Author and license, as recorded in CREDITS.md. */
  detail: string;
}

/** Summary of CREDITS.md (a test keeps both in sync). */
export const FOOTER_CREDITS: readonly FooterCredit[] = [
  { asset: "Code", detail: "INITIAL AUTO contributors, MIT license" },
  { asset: "Logotype and favicon", detail: "Original work, MIT license" },
  { asset: "Typefaces", detail: "Archivo and JetBrains Mono, SIL Open Font License 1.1" },
  { asset: "AE86 geometry", detail: "Original demonstration geometry, MIT license" },
];

export interface FooterProps {
  credits?: readonly FooterCredit[];
  creditsHeading?: string;
  demoNotice?: string;
  aboutLabel?: string;
}

/** Footer (contentinfo landmark) with asset credits and the demonstration-geometry notice. */
export function Footer({
  credits = FOOTER_CREDITS,
  creditsHeading = "Credits and licenses",
  demoNotice = "Vehicle geometry is demonstrative, not an exact replica.",
  aboutLabel = "About the project",
}: FooterProps) {
  return (
    <footer className="border-t border-hairline px-margin py-8 text-caption text-muted">
      <h2 className="type-eyebrow text-paper">
        {creditsHeading}
      </h2>
      <dl className="mt-4 grid gap-x-8 gap-y-2 sm:grid-cols-2">
        {credits.map((credit) => (
          <div key={credit.asset} className="flex flex-wrap gap-x-2">
            <dt className="text-paper">{credit.asset}</dt>
            <dd>{credit.detail}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-6">{demoNotice}</p>
      <p className="mt-2">
        <Link to="/about" className="rounded-sm text-paper underline underline-offset-4 hover:text-accent">
          {aboutLabel}
        </Link>
      </p>
    </footer>
  );
}
