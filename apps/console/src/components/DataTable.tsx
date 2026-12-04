import type { ReactNode } from "react";
import DataTableRow, { type DataTableRowAttributes } from "@/components/DataTableRow";
import SortHeaderLink from "@/components/SortHeaderLink";

export interface DataTableColumn<T> {
  id: string;
  /** Header text; also the accessible name of the column. */
  header: string;
  /** Keep the header for screen readers but do not show it (e.g. a photo column). */
  hideHeader?: boolean;
  /** Content of the cell for one row. */
  cell: (row: T) => ReactNode;
  /** The row's main cell: becomes `<th scope="row">` and, with `getRowHref`, holds the link that covers the row. */
  rowHeader?: boolean;
  /** Extra classes for this column's `<td>`/`<th>` (e.g. `font-mono`, `whitespace-nowrap`). */
  className?: string;
  /** Extra classes for the header cell (e.g. a width). */
  headerClassName?: string;
  /** Makes the header a link that sorts by this column. */
  sort?: {
    href: string;
    /** Current state of this column, announced via `aria-sort`. */
    direction: "asc" | "desc" | null;
    /** Accessible name of the link, e.g. "Sort by Title". */
    label: string;
  };
}

export interface DataTableProps<T> {
  /** Accessible name of the table and of its scrollable region. */
  caption: string;
  columns: DataTableColumn<T>[];
  rows: T[];
  getRowKey: (row: T) => string | number;
  /** Makes every row clickable: the row-header cell becomes a link to this URL. */
  getRowHref?: (row: T) => string;
  /** Extra attributes of a row, e.g. a class for a highlight or a `data-` marker. */
  getRowProps?: (row: T) => DataTableRowAttributes | undefined;
  /** Below this width the table scrolls sideways instead of squeezing. */
  minWidthClassName?: string;
}

/** A table built from column definitions. Server component: cell renderers are plain functions. */
export function DataTable<T>({
  caption,
  columns,
  rows,
  getRowKey,
  getRowHref,
  getRowProps,
  minWidthClassName = "min-w-[44rem]",
}: DataTableProps<T>) {
  return (
    // Focusable so keyboard users can scroll the table sideways on narrow screens.
    <div role="region" aria-label={caption} tabIndex={0} className="overflow-x-auto">
      <table className={`w-full text-left text-sm ${minWidthClassName}`}>
        <caption className="visually-hidden">{caption}</caption>
        <thead className="border-b border-line bg-filament text-charcoal">
          <tr>
            {columns.map((column) => (
              <th
                key={column.id}
                scope="col"
                aria-sort={
                  column.sort ? (column.sort.direction === "asc" ? "ascending" : column.sort.direction === "desc" ? "descending" : "none") : undefined
                }
                className={`px-4 py-3 font-semibold ${column.headerClassName ?? ""}`.trim()}
              >
                {column.sort ? (
                  <SortHeaderLink header={column.header} sort={column.sort} />
                ) : column.hideHeader ? (
                  <span className="visually-hidden">{column.header}</span>
                ) : (
                  column.header
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line text-ink">
          {rows.map((row) => (
            <DataTableRow key={getRowKey(row)} row={row} columns={columns} href={getRowHref?.(row)} attributes={getRowProps?.(row)} />
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default DataTable;
