import type { OrderListItem, Page, SortDirection } from "@maple-print-lab/db";
import ButtonLink from "@/components/ButtonLink";
import EmptyState from "@/components/EmptyState";
import ActiveOrdersTable from "@/components/orders/ActiveOrdersTable";
import FinishedOrdersTable from "@/components/orders/FinishedOrdersTable";
import PageHeader from "@/components/PageHeader";
import type { Dictionary, Locale } from "@/lib/i18n";

export interface OrdersScreenProps {
  t: Dictionary;
  locale: Locale;
  /** Orders in progress and in the print queue, all of them. */
  active: OrderListItem[];
  /** One page of ready and delivered orders. */
  finished: Page<OrderListItem>;
  pageSize: number;
  /** Order of the status groups of the finished orders; "asc" is the default: ready, then delivered. */
  statusDir: SortDirection;
}

export function OrdersScreen({ t, locale, active, finished, pageSize, statusDir }: OrdersScreenProps) {
  const p = t.pages.orders;

  return (
    <div className="space-y-8">
      <PageHeader title={p.heading} description={p.description} actions={<ButtonLink href="/orders/new">{p.list.newButton}</ButtonLink>} />

      {active.length === 0 && finished.total === 0 ? (
        <EmptyState title={p.list.emptyTitle} body={p.list.emptyBody} />
      ) : (
        <>
          <ActiveOrdersTable t={p} locale={locale} orders={active} />
          <FinishedOrdersTable
            t={p}
            locale={locale}
            orders={finished.items}
            total={finished.total}
            page={finished.page}
            pageCount={finished.pageCount}
            pageSize={pageSize}
            statusDir={statusDir}
          />
        </>
      )}
    </div>
  );
}

export default OrdersScreen;
