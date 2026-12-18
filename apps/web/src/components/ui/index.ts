/**
 * Base components of the INITIAL AUTO design system.
 * Flat editorial style: no shadows, gradients or glassmorphism (enforced by ui.test.tsx).
 * Pure DOM components: no three.js, safe for the landing chunk.
 */
export { Button, buttonClasses } from "./Button.js";
export type { ButtonProps, ButtonVariant, IconButtonProps, TextButtonProps } from "./Button.js";
export { NavigationLink } from "./NavigationLink.js";
export type { NavigationLinkProps } from "./NavigationLink.js";
export { DEFAULT_NAV_ITEMS, Header } from "./Header.js";
export type { HeaderProps, NavItem } from "./Header.js";
export { FOOTER_CREDITS, Footer } from "./Footer.js";
export type { FooterCredit, FooterProps } from "./Footer.js";
export { STATUS_LABELS, StatusBadge } from "./StatusBadge.js";
export type { StatusBadgeProps, VerificationStatus } from "./StatusBadge.js";
export {
  DEFAULT_SPEC_ROW_LABELS,
  SpecList,
  SpecRow,
  effectiveStatus,
  formatSpecValue,
  safeExternalHref,
} from "./SpecRow.js";
export type { SpecRowLabels, SpecRowProps, SpecSource } from "./SpecRow.js";
export { StatusTooltip } from "./StatusTooltip.js";
export type { StatusTooltipProps } from "./StatusTooltip.js";
export { SectionHeading } from "./SectionHeading.js";
export type { SectionHeadingLevel, SectionHeadingProps } from "./SectionHeading.js";
