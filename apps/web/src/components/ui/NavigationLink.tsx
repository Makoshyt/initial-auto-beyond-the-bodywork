import type { ReactNode } from "react";
import { NavLink } from "react-router-dom";
import { cx } from "./cx.js";

export interface NavigationLinkProps {
  to: string;
  children: ReactNode;
  /** Only mark as active on an exact match (react-router `end`). */
  end?: boolean;
  className?: string;
}

/**
 * Navigation link with the active page announced by aria-current="page"
 * (set by react-router's NavLink) and also shown by an underline, so the
 * state never depends on color alone (WCAG 1.4.1).
 */
export function NavigationLink({ to, children, end = false, className }: NavigationLinkProps) {
  return (
    <NavLink
      to={to}
      end={end}
      className={({ isActive }) =>
        cx(
          "inline-flex min-h-11 items-center rounded-sm px-2 type-eyebrow transition-colors",
          isActive
            ? "text-accent underline decoration-2 underline-offset-8"
            : "text-paper hover:text-accent",
          className,
        )
      }
    >
      {children}
    </NavLink>
  );
}
