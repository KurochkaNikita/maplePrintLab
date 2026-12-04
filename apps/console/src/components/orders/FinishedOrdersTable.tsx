import type { OrderListItem, SortDirection } from "@maple-print-lab/db";
import DataTable from "@/components/DataTable";
import ListPagination from "@/components/ListPagination";
import DashboardSection from "@/components/dashboard/DashboardSection";
import { orderColumns } from "@/components/orders/order-columns";
import { ordersListHref } from "@/lib/finance/list-params";
import type { Dictionary, Locale } from "@/lib/i18n";

export interface FinishedOrdersTableProps {
  t: Dictionary["pages"]["orders"];
  locale: Locale;
  /** One page of ready and delivered orders. */
  orders: OrderListItem[];
  total: number;
  page: number;
  pageCount: number;
  pageSize: number;
  /** Order of the status groups; "asc": ready, then delivered. */
  statusDir: SortDirection;
}

const SECTION_ID = "finished-orders";

/** Orders that are made: waiting to be handed over, or already delivered. */
export function FinishedOrdersTable({ t, locale, orders, total, page, pageCount, pageSize, statusDir }: FinishedOrdersTableProps) {
  const c = orderColumns(t, locale);
  const status = {
    ...c.status,
    // A new order of the groups starts from the first page.
    sort: { href: ordersListHref({ statusDir: statusDir === "asc" ? "desc" : "asc" }), direction: statusDir, label: t.list.sortByStatus },
  };
  // The anchor keeps this table in view when the page changes.
  const getHref = (target: number) => `${ordersListHref({ statusDir, page: target })}#${SECTION_ID}`;

  return (
    <DashboardSection id={SECTION_ID} title={t.list.finishedTitle}>
      <div className="overflow-hidden rounded-2xl border border-line bg-white shadow-sm">
        {total ? (
          <>
            <DataTable
              caption={t.list.finishedTitle}
              columns={[c.items, c.channel, status, c.date, c.profit]}
              rows={orders}
              getRowKey={(o) => o.id}
              getRowHref={(o) => `/orders/${o.id}`}
              minWidthClassName="min-w-[40rem]"
            />
            <ListPagination labels={t.list.pagination} getHref={getHref} page={page} pageCount={pageCount} pageSize={pageSize} total={total} count={orders.length} />
          </>
        ) : (
          <p className="p-4 text-sm text-ink">{t.list.finishedEmpty}</p>
        )}
      </div>
    </DashboardSection>
  );
}

export default FinishedOrdersTable;
