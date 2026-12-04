import type { Metadata } from "next";
import { createDb, listActiveOrders, listFinishedOrders } from "@maple-print-lab/db";
import { parseStatusDir } from "@/lib/finance/list-params";
import { getDict, getLocale } from "@/lib/i18n/server";
import OrdersScreen from "@/screens/orders/OrdersScreen";

const PAGE_SIZE = 20;

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getDict()).pages.orders.metaTitle };
}

export default async function OrdersPage({ searchParams }: { searchParams: Promise<{ page?: string; status?: string }> }) {
  const query = await searchParams;
  const statusDir = parseStatusDir(query.status);
  const db = createDb();
  const [t, locale, active, finished] = await Promise.all([
    getDict(),
    getLocale(),
    listActiveOrders(db),
    listFinishedOrders(db, { page: Number(query.page), pageSize: PAGE_SIZE, statusDir }),
  ]);

  return <OrdersScreen t={t} locale={locale} active={active} finished={finished} pageSize={PAGE_SIZE} statusDir={statusDir} />;
}
