import type { OrderListItem } from "@maple-print-lab/db";
import type { DataTableColumn } from "@/components/DataTable";
import OrderStatusIcon from "@/components/orders/OrderStatusIcon";
import { formatDate, formatMoney } from "@/lib/finance/format";
import type { Dictionary, Locale } from "@/lib/i18n";

const numeric = "text-right tabular-nums whitespace-nowrap";

/** The columns of the order tables, by name, so each table picks its own set. `itemsClassName` caps the truncated item names. */
export function orderColumns(t: Dictionary["pages"]["orders"], locale: Locale, itemsClassName = "max-w-52") {
  const { columns } = t.list;
  return {
    // The row header holds the link that opens the order: without it the rows cannot be clicked.
    items: { id: "items", header: columns.items, rowHeader: true, cell: (o) => <span className={`block truncate ${itemsClassName}`}>{o.summary || "—"}</span> },
    channel: { id: "channel", header: columns.channel, cell: (o) => o.channelName },
    status: { id: "status", header: columns.status, cell: (o) => o.status && <OrderStatusIcon status={o.status} label={t.status[o.status]} /> },
    date: { id: "date", header: columns.date, className: "whitespace-nowrap", cell: (o) => formatDate(o.orderedOn, locale) },
    profit: { id: "profit", header: columns.profit, className: numeric, headerClassName: "text-right", cell: (o) => formatMoney(o.revenue - o.cost, locale) },
  } satisfies Record<string, DataTableColumn<OrderListItem>>;
}
