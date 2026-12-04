import type { OrderListItem } from "@maple-print-lab/db";
import type { DataTableColumn } from "@/components/DataTable";
import QueueHandle from "@/components/orders/QueueHandle";
import QueueStatusCell from "@/components/orders/QueueStatusCell";
import { orderColumns } from "@/components/orders/order-columns";
import type { QueueOrdering } from "@/hooks/useQueueOrdering";
import type { Dictionary, Locale } from "@/lib/i18n";

/** Columns of the active orders: the place in the queue first, with its handle, then the order itself. */
export function activeOrderColumns(
  t: Dictionary["pages"]["orders"],
  locale: Locale,
  { pickedId, handleProps }: Pick<QueueOrdering, "pickedId" | "handleProps">,
): DataTableColumn<OrderListItem>[] {
  // Without the source and date there is room for longer item names.
  const c = orderColumns(t, locale, "max-w-sm");

  const queue: DataTableColumn<OrderListItem> = {
    id: "queue",
    header: t.list.columns.queue,
    className: "w-32 whitespace-nowrap",
    headerClassName: "w-32",
    cell: (o) =>
      o.queue && (
        <QueueHandle {...handleProps({ id: o.id, ...o.queue })} t={t.queue} orderId={o.id} orderName={o.summary} position={o.queue.position} pickedId={pickedId} />
      ),
  };
  const status: DataTableColumn<OrderListItem> = {
    ...c.status,
    cell: (o) => o.status && <QueueStatusCell orderId={o.id} orderName={o.summary} status={o.status} label={t.status[o.status]} next={o.queue?.position === 1} />,
  };

  return [queue, c.items, status, c.profit];
}
