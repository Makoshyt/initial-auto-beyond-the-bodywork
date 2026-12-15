# Credits and asset licenses

This file records the authorship and license of every non-code asset shipped with INITIAL AUTO.
Code is MIT (see [LICENSE](LICENSE)). Assets from third parties are only accepted under the
policy in [`docs/pt-BR/02-modelos-3d-e-licencas.md`](docs/pt-BR/02-modelos-3d-e-licencas.md).

## Brand identity (original work)

All brand assets below are **original work created for this project** by the INITIAL AUTO
contributors on 2026-12-15 and released under the **MIT** license, the same as the code.
The letterforms are drawn by hand as straight-line polygons on a fixed grid; they are not
derived from any typeface, and no third-party logo, trademark, badge or manufacturer emblem
is used or imitated. The red "track lines" detail is an abstract pair of lane markings.

| Asset | Path | Author | License | Notes |
| --- | --- | --- | --- | --- |
| Logotype (wordmark "INITIAL AUTO" + track lines) | `apps/web/public/logo.svg` | INITIAL AUTO contributors | MIT | Editorial white `#f4f4f0` + signal red `#e32636`, for dark backgrounds |
| Monochrome logotype | `apps/web/public/logo-mono.svg` | INITIAL AUTO contributors | MIT | Single color (`currentColor`; black when used as `<img>`) |
| Favicon ("IA" monogram + track lines) | `apps/web/public/favicon.svg` | INITIAL AUTO contributors | MIT | Geometry defined in `tools/brand/icons.ts` |
| Apple touch icon (180 × 180) | `apple-touch-icon.png` (generated) | INITIAL AUTO contributors | MIT | Rendered from the favicon geometry by `tools/brand/icons.ts` at dev/build time |
| Web app icons (192 × 192, 512 × 512) | `icon-192.png`, `icon-512.png` (generated) | INITIAL AUTO contributors | MIT | Same source as the apple touch icon |
| Web app manifest | `apps/web/public/manifest.webmanifest` | INITIAL AUTO contributors | MIT | |

## Illustrations (original work)

Original vector line art drawn for this project by the INITIAL AUTO contributors on 2026-12-15
and released under the **MIT** license. It is not traced from, or derived from, any photograph,
blueprint, manufacturer drawing or third-party artwork, and carries no logo, badge or trademark.
Proportions are illustrative: it depicts the **demonstration geometry**, not an exact replica,
and the technical lines intentionally carry no numeric dimensions.

| Asset | Path | Author | License | Notes |
| --- | --- | --- | --- | --- |
| Hero illustration (AE86 demo, side silhouette with technical lines) | `apps/web/src/components/hero/HeroIllustration.tsx` | INITIAL AUTO contributors | MIT | Inline SVG on the landing page; colors from the design tokens; labelled "demonstration illustration" in en and pt-BR |

Real photographs will only replace or complement this art after their license is verified.

## Fonts (third party, self-hosted)

| Font | Package | License |
| --- | --- | --- |
| Archivo (variable, weight + width) | `@fontsource-variable/archivo` | SIL Open Font License 1.1 |
| JetBrains Mono | `@fontsource/jetbrains-mono` | SIL Open Font License 1.1 |

The logotype does not embed or outline either font.

## 3D geometry

| Asset | Path | Author | License | Notes |
| --- | --- | --- | --- | --- |
| AE86 demonstration geometry | `procedural:ae86-demo` (`packages/ivf-examples/ae86-demo`) | INITIAL AUTO contributors | MIT | Demonstration geometry — not an exact replica |

## Adding an asset

Every new asset needs a row here (asset, path, author, license, notes) in the same pull request.
Photographs and third-party models are only merged after the license is verified.
