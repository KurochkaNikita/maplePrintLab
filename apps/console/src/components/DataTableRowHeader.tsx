import type { ReactNode } from "react";
import Link from "next/link";

export interface DataTableRowHeaderProps {
  /** Turns the content into a link stretched over the whole row. */
  href?: string;
  className?: string;
  children: ReactNode;
}

/** The main cell of a row, which names it for screen readers. */
export function DataTableRowHeader({ href, className = "", children }: DataTableRowHeaderProps) {
  return (
    <th scope="row" className={`px-4 py-1 font-medium ${className}`.trim()}>
      {href ? (
        <Link
          href={href}
          className="inline-flex min-h-11 items-center font-semibold text-charcoal underline-offset-4 after:absolute after:inset-0 after:content-[''] hover:text-amber-deep hover:underline"
        >
          {children}
        </Link>
      ) : (
        children
      )}
    </th>
  );
}

export default DataTableRowHeader;
