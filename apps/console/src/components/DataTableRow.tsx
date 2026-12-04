import type { HTMLAttributes } from "react";
import type { DataTableColumn } from "@/components/DataTable";
import DataTableRowHeader from "@/components/DataTableRowHeader";

/** Extra attributes of a row, e.g. a class for a highlight or a `data-` marker. */
export type DataTableRowAttributes = HTMLAttributes<HTMLTableRowElement> & Record<`data-${string}`, string | number>;

export interface DataTableRowProps<T> {
  row: T;
  columns: DataTableColumn<T>[];
  /** Makes the whole row clickable through its row-header cell. */
  href?: string;
  attributes?: DataTableRowAttributes;
}

/** One row of a `DataTable`: a cell per column. */
export function DataTableRow<T>({ row, columns, href, attributes }: DataTableRowProps<T>) {
  const { className = "", ...rest } = attributes ?? {};

  return (
    <tr {...rest} className={`relative transition-colors focus-within:bg-filament/70 hover:bg-filament/70 ${className}`.trim()}>
      {columns.map((column) =>
        column.rowHeader ? (
          <DataTableRowHeader key={column.id} href={href} className={column.className}>
            {column.cell(row)}
          </DataTableRowHeader>
        ) : (
          <td key={column.id} className={`px-4 py-3 ${column.className ?? ""}`.trim()}>
            {column.cell(row)}
          </td>
        ),
      )}
    </tr>
  );
}

export default DataTableRow;
