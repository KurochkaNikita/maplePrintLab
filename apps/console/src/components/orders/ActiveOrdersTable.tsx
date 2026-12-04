"use client";

import type { OrderListItem } from "@maple-print-lab/db";
import DataTable from "@/components/DataTable";
import DashboardSection from "@/components/dashboard/DashboardSection";
import QueueHint from "@/components/orders/QueueHint";
import { activeOrderColumns } from "@/components/orders/active-order-columns";
import { useQueueOrdering } from "@/hooks/useQueueOrdering";
import type { Dictionary, Locale } from "@/lib/i18n";

export interface ActiveOrdersTableProps {
  t: Dictionary["pages"]["orders"];
  locale: Locale;
  /** In progress first, then the queue in print order. */
  orders: OrderListItem[];
}

/** Orders that still need work; the queued ones are reordered by their handles. */
export function ActiveOrdersTable({ t, locale, orders }: ActiveOrdersTableProps) {
  const queue = useQueueOrdering(orders);

  return (
    <DashboardSection id="active-orders" title={t.list.activeTitle}>
      {queue.sortable && <QueueHint t={t.queue} pickedName={queue.pickedName} />}
      <div className="overflow-hidden rounded-2xl border border-line bg-white shadow-sm">
        {queue.rows.length ? (
          <DataTable
            caption={t.list.activeTitle}
            columns={activeOrderColumns(t, locale, queue)}
            rows={queue.rows}
            getRowKey={(o) => o.id}
            getRowHref={(o) => `/orders/${o.id}`}
            getRowProps={queue.getRowProps}
            minWidthClassName="min-w-[38rem]"
          />
        ) : (
          <p className="p-4 text-sm text-ink">{t.list.activeEmpty}</p>
        )}
      </div>
    </DashboardSection>
  );
}

export default ActiveOrdersTable;
