import type { ButtonHTMLAttributes, ReactNode } from "react";
import { cx } from "./cx.js";

export type ButtonVariant = "primary" | "outline" | "icon";

/*
 * Flat, editorial buttons: solid fill or 1px line, square-ish corners.
 * No shadows, gradients or blur (design system rule). Focus ring comes from
 * the global :focus-visible rule in styles.css and is never removed here.
 * Minimum target 44 × 44 px (WCAG 2.5.8 asks for 24 px; 44 px is the comfortable size).
 */
const BASE =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-sm font-mono text-caption font-bold uppercase tracking-[0.2em] transition-colors disabled:cursor-not-allowed disabled:opacity-50";

const VARIANTS: Record<ButtonVariant, string> = {
  // carbon on signal-bright = 6.09:1 (AA); hover carbon on editorial = 17.96:1.
  primary: "bg-accent px-6 py-3 text-ink hover:bg-paper",
  // editorial on carbon/graphite (AAA); border is a UI boundary ≥ 3:1.
  outline: "border border-paper bg-transparent px-6 py-3 text-paper hover:border-accent hover:text-accent",
  // metal border on carbon = 6.09:1 (≥ 3:1 non-text contrast).
  icon: "size-11 border border-muted bg-transparent p-0 text-paper hover:border-accent hover:text-accent",
};

/** Class names of a button variant; also used to style links that look like buttons. */
export function buttonClasses(variant: ButtonVariant = "primary", className?: string): string {
  return cx(BASE, VARIANTS[variant], className);
}

type NativeButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "className" | "children">;

export interface TextButtonProps extends NativeButtonProps {
  variant?: "primary" | "outline";
  className?: string;
  children: ReactNode;
}

export interface IconButtonProps extends Omit<NativeButtonProps, "aria-label" | "aria-labelledby"> {
  variant: "icon";
  /** Accessible name (required: an icon alone has no text). Also shown as a tooltip. */
  label: string;
  className?: string;
  /** The icon (decorative; hidden from assistive technology). */
  children: ReactNode;
}

export type ButtonProps = TextButtonProps | IconButtonProps;

/** Accessible button: primary (filled), outline (line) or icon (with a required label). Defaults to type="button". */
export function Button(props: ButtonProps) {
  if (props.variant === "icon") {
    const { variant, label, className, children, type = "button", ...rest } = props;
    return (
      <button {...rest} type={type} aria-label={label} title={label} className={buttonClasses(variant, className)}>
        <span aria-hidden="true" className="inline-flex">
          {children}
        </span>
      </button>
    );
  }
  const { variant = "primary", className, children, type = "button", ...rest } = props;
  return (
    <button {...rest} type={type} className={buttonClasses(variant, className)}>
      {children}
    </button>
  );
}
