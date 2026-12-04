import { and, asc, count, desc, eq, gte, inArray, isNull, lte, max, ne, or, sql } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import type { Db } from "./client";
import { queueEnd, queueNumber, statusGroupSize } from "./order-queue";
import { isUniqueViolation } from "./products";
import {
  expenses,
  financeOptions,
  orderItems,
  orderRequests,
  orders,
  productTranslations,
  products,
  type FinanceOptionKind,
  type OrderStatus,
} from "./schema";
import type { PrintJob } from "./print-job";

export type { FinanceOptionKind };

/** Pages add up money as numbers: amounts are small and have at most two decimals. */
const money = (value: string | null | undefined) => Number(value ?? 0);

function runBatch(db: Db, statements: BatchItem<"pg">[]) {
  return db.batch(statements as [BatchItem<"pg">, ...BatchItem<"pg">[]]);
}

// ---------------------------------------------------------------------------
// Pick-lists: sales channels and expense categories
// ---------------------------------------------------------------------------

export type FinanceOption = { id: number; name: string; /** Orders or expenses that use it. */ usage: number };

/**
 * Orders reference channels, expenses reference categories. The outer table is named in full on purpose:
 * drizzle prints a bare `"id"` inside a subquery, which would silently mean the inner table's own `id`.
 */
const usageOf = (kind: FinanceOptionKind) =>
  kind === "channel"
    ? sql<number>`(select count(*)::int from ${orders} where ${orders.channelId} = "finance_options"."id")`
    : sql<number>`(select count(*)::int from ${expenses} where ${expenses.categoryId} = "finance_options"."id")`;

export async function listFinanceOptions(db: Db, kind: FinanceOptionKind): Promise<FinanceOption[]> {
  return db
    .select({ id: financeOptions.id, name: financeOptions.name, usage: usageOf(kind) })
    .from(financeOptions)
    .where(eq(financeOptions.kind, kind))
    .orderBy(asc(financeOptions.sortOrder), asc(financeOptions.id));
}

export async function financeOptionExists(db: Db, kind: FinanceOptionKind, id: number): Promise<boolean> {
  const [row] = await db
    .select({ id: financeOptions.id })
    .from(financeOptions)
    .where(and(eq(financeOptions.kind, kind), eq(financeOptions.id, id)))
    .limit(1);
  return !!row;
}

export type FinanceOptionResult = { ok: true } | { ok: false; reason: "taken" | "notFound" | "inUse" };

export async function createFinanceOption(db: Db, kind: FinanceOptionKind, name: string): Promise<FinanceOptionResult> {
  try {
    const [row] = await db.select({ highest: max(financeOptions.sortOrder) }).from(financeOptions).where(eq(financeOptions.kind, kind));
    await db.insert(financeOptions).values({ kind, name, sortOrder: (row?.highest ?? -1) + 1 });
    return { ok: true };
  } catch (e) {
    if (isUniqueViolation(e)) return { ok: false, reason: "taken" };
    throw e;
  }
}

export async function renameFinanceOption(
  db: Db,
  kind: FinanceOptionKind,
  id: number,
  name: string,
): Promise<FinanceOptionResult> {
  try {
    const updated = await db
      .update(financeOptions)
      .set({ name, updatedAt: new Date() })
      .where(and(eq(financeOptions.kind, kind), eq(financeOptions.id, id)))
      .returning({ id: financeOptions.id });
    return updated.length ? { ok: true } : { ok: false, reason: "notFound" };
  } catch (e) {
    if (isUniqueViolation(e)) return { ok: false, reason: "taken" };
    throw e;
  }
}

/** An option that orders or expenses still use cannot be deleted: history would lose its label. */
export async function deleteFinanceOption(db: Db, kind: FinanceOptionKind, id: number): Promise<FinanceOptionResult> {
  const [row] = await db
    .select({ usage: usageOf(kind) })
    .from(financeOptions)
    .where(and(eq(financeOptions.kind, kind), eq(financeOptions.id, id)))
    .limit(1);
  if (!row) return { ok: false, reason: "notFound" };
  if (row.usage > 0) return { ok: false, reason: "inUse" };
  await db.delete(financeOptions).where(and(eq(financeOptions.kind, kind), eq(financeOptions.id, id)));
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Catalogue products as order lines
// ---------------------------------------------------------------------------

export type ProductSaleOption = {
  id: number;
  title: string;
  /** Price of one piece (the first tier for volume pricing), "" when unknown. */
  price: string;
  /** Our cost of one piece, "" when not entered. */
  cost: string;
  printJob: PrintJob | null;
};

export async function listProductSaleOptions(db: Db): Promise<ProductSaleOption[]> {
  const rows = await db
    .select({
      id: products.id,
      slug: products.slug,
      title: productTranslations.title,
      priceAmount: products.priceAmount,
      priceTiers: products.priceTiers,
      costAmount: products.costAmount,
      printJob: products.printJob,
    })
    .from(products)
    .leftJoin(productTranslations, and(eq(productTranslations.productId, products.id), eq(productTranslations.locale, "en")))
    .orderBy(asc(products.sortOrder), asc(products.id));
  return rows.map((r) => ({
    id: r.id,
    title: r.title ?? r.slug,
    price: r.priceAmount ?? (r.priceTiers?.[0] ? r.priceTiers[0].amount.toFixed(2) : ""),
    cost: r.costAmount ?? "",
    printJob: r.printJob,
  }));
}

export async function productExists(db: Db, id: number): Promise<boolean> {
  const [row] = await db.select({ id: products.id }).from(products).where(eq(products.id, id)).limit(1);
  return !!row;
}

// ---------------------------------------------------------------------------
// Orders
// ---------------------------------------------------------------------------

export type OrderItemInput = {
  /** Null for a custom item. */
  productId: number | null;
  description: string;
  quantity: number;
  /** Decimal string, price of one piece. */
  unitPrice: string;
  /** Decimal string, our cost of one piece. */
  unitCost: string;
  /** The calculation behind `unitCost`, or null when it was typed in. */
  printJob: PrintJob | null;
};

export type OrderInput = {
  /** YYYY-MM-DD */
  orderedOn: string;
  channelId: number;
  status: OrderStatus;
  note: string;
  items: OrderItemInput[];
};

/** A stored status can be empty (the column allows it); saving an order requires one. */
export type OrderRecord = Omit<OrderInput, "status"> & { id: string; status: OrderStatus | null };

export type OrderListItem = {
  id: string;
  orderedOn: string;
  channelName: string;
  status: OrderStatus | null;
  /** Place in the print queue counted from 1, and the queue length; null unless the order is queued. */
  queue: { position: number; length: number } | null;
  note: string;
  /** Line descriptions joined with commas. */
  summary: string;
  revenue: number;
  cost: number;
};

export type Page<T> = { items: T[]; total: number; page: number; pageCount: number };

const lineRevenue = sql`${orderItems.quantity} * ${orderItems.unitPrice}`;
const lineCost = sql`${orderItems.quantity} * ${orderItems.unitCost}`;

export function clampPage(total: number, page: number, pageSize: number) {
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  return { pageCount, current: Math.min(Math.max(1, Math.floor(page) || 1), pageCount) };
}

/** Rank of a status group: ready to hand over, then being made, then waiting to be printed, then delivered. */
const statusRank = sql`case ${orders.status} when 'done' then 0 when 'in_progress' then 1 when 'queued' then 2 when 'delivered' then 3 end`;

/** Rows of an order list: one per order, with its lines summed up. */
function selectOrderList(db: Db) {
  return db
    .select({
      id: orders.id,
      orderedOn: orders.orderedOn,
      channelName: financeOptions.name,
      status: orders.status,
      queueNumber,
      statusGroupSize,
      note: orders.note,
      summary: sql<string>`coalesce(string_agg(${orderItems.description}, ', ' order by ${orderItems.id}), '')`,
      revenue: sql<string>`coalesce(sum(${lineRevenue}), 0)`,
      cost: sql<string>`coalesce(sum(${lineCost}), 0)`,
    })
    .from(orders)
    .innerJoin(financeOptions, eq(financeOptions.id, orders.channelId))
    .leftJoin(orderItems, eq(orderItems.orderId, orders.id))
    .$dynamic();
}

type OrderListRow = Awaited<ReturnType<typeof selectOrderList>>[number];

function toOrderListItem({ queueNumber: position, statusGroupSize: length, revenue, cost, ...row }: OrderListRow): OrderListItem {
  return { ...row, queue: position === null ? null : { position, length }, revenue: money(revenue), cost: money(cost) };
}

/** Sorting inside the status groups: the queue by its own order, everything else newest first. */
const withinGroup = [sql`${queueNumber} asc nulls last`, desc(orders.orderedOn), desc(orders.createdAt)];

/** Orders that still need work: being made, or waiting in the print queue. */
const isActive = inArray(orders.status, ["in_progress", "queued"]);
/** The rest: ready, delivered, and old orders without a status. */
const isFinished = or(isNull(orders.status), inArray(orders.status, ["done", "delivered"]));

/** All active orders, never paged so that the whole queue can be reordered: in progress first, then the queue in print order. */
export async function listActiveOrders(db: Db): Promise<OrderListItem[]> {
  const rows = await selectOrderList(db)
    .where(isActive)
    .groupBy(orders.id, financeOptions.name)
    .orderBy(sql`${statusRank} asc`, ...withinGroup);
  return rows.map(toOrderListItem);
}

/**
 * Finished orders grouped by status (ready, then delivered), newest first inside a group. `statusDir: "desc"` reverses
 * the groups only; orders without a status come last either way.
 */
export async function listFinishedOrders(
  db: Db,
  { page = 1, pageSize = 20, statusDir = "asc" }: { page?: number; pageSize?: number; statusDir?: "asc" | "desc" } = {},
): Promise<Page<OrderListItem>> {
  const [{ total }] = await db.select({ total: count() }).from(orders).where(isFinished);
  const { pageCount, current } = clampPage(total, page, pageSize);

  const rows = await selectOrderList(db)
    .where(isFinished)
    .groupBy(orders.id, financeOptions.name)
    .orderBy(statusDir === "desc" ? sql`${statusRank} desc nulls last` : sql`${statusRank} asc nulls last`, ...withinGroup)
    .limit(pageSize)
    .offset((current - 1) * pageSize);

  return { items: rows.map(toOrderListItem), total, page: current, pageCount };
}

export async function findOrder(db: Db, id: string): Promise<OrderRecord | null> {
  const [row] = await db.select().from(orders).where(eq(orders.id, id)).limit(1);
  if (!row) return null;
  const items = await db.select().from(orderItems).where(eq(orderItems.orderId, id)).orderBy(asc(orderItems.id));
  return {
    id: row.id,
    orderedOn: row.orderedOn,
    channelId: row.channelId,
    status: row.status,
    note: row.note,
    items: items.map((i) => ({
      productId: i.productId,
      description: i.description,
      quantity: i.quantity,
      unitPrice: i.unitPrice,
      unitCost: i.unitCost,
      printJob: i.printJob,
    })),
  };
}

function itemRows(orderId: string, input: OrderInput) {
  return input.items.map((item) => ({ orderId, ...item }));
}

/** The order and its lines in one atomic batch; the id is generated here so the lines can point at it. */
export async function createOrder(db: Db, input: OrderInput, fromRequestId?: string): Promise<string> {
  const id = crypto.randomUUID();
  const queuePosition = input.status === "queued" ? queueEnd : null;
  await runBatch(db, [
    db.insert(orders).values({ id, orderedOn: input.orderedOn, channelId: input.channelId, status: input.status, queuePosition, note: input.note }),
    db.insert(orderItems).values(itemRows(id, input)),
    // Converting an enquiry: link it and close it in the same batch, only if it was not converted before.
    ...(fromRequestId
      ? [
          db
            .update(orderRequests)
            .set({ orderId: id, status: "converted" })
            .where(and(eq(orderRequests.id, fromRequestId), isNull(orderRequests.orderId))),
        ]
      : []),
  ]);
  return id;
}

/** Returns false when the order does not exist. */
export async function updateOrder(db: Db, id: string, input: OrderInput): Promise<boolean> {
  const [current] = await db.select({ status: orders.status }).from(orders).where(eq(orders.id, id)).limit(1);
  if (!current) return false;
  // An order that stays queued keeps its place (`undefined` leaves the column alone); one that joins goes to the end.
  const queuePosition = input.status !== "queued" ? null : current.status === "queued" ? undefined : queueEnd;
  await runBatch(db, [
    db
      .update(orders)
      .set({ orderedOn: input.orderedOn, channelId: input.channelId, status: input.status, queuePosition, note: input.note, updatedAt: new Date() })
      .where(eq(orders.id, id)),
    db.delete(orderItems).where(eq(orderItems.orderId, id)),
    db.insert(orderItems).values(itemRows(id, input)),
  ]);
  return true;
}

export async function deleteOrder(db: Db, id: string): Promise<boolean> {
  const deleted = await db.delete(orders).where(eq(orders.id, id)).returning({ id: orders.id });
  return deleted.length > 0;
}

/** Orders not handed over yet, in the same order as the orders list. */
export async function listOpenOrders(db: Db, limit = 10): Promise<OrderListItem[]> {
  const rows = await selectOrderList(db)
    .where(isUnpaid)
    .groupBy(orders.id, financeOptions.name)
    .orderBy(sql`${statusRank} asc nulls last`, ...withinGroup)
    .limit(limit);
  return rows.map(toOrderListItem);
}

export type OrderStageCounts = { done: number; inProgress: number; queued: number };

/** How many orders wait to be handed over, are being made and wait to be printed, over all time. */
export async function countOrderStages(db: Db): Promise<OrderStageCounts> {
  const rows = await db.select({ status: orders.status, total: count() }).from(orders).groupBy(orders.status);
  const totalOf = (status: OrderStatus) => rows.find((r) => r.status === status)?.total ?? 0;
  return { done: totalOf("done"), inProgress: totalOf("in_progress"), queued: totalOf("queued") };
}

export type PopularItem = { description: string; quantity: number };

/** Most ordered items by pieces. Unpaid orders count too: this is demand, not money. */
export async function listPopularItems(db: Db, { from, to }: { from: string; to: string }, limit = 5): Promise<PopularItem[]> {
  const rows = await db
    .select({ description: orderItems.description, quantity: sql<string>`sum(${orderItems.quantity})` })
    .from(orders)
    .innerJoin(orderItems, eq(orderItems.orderId, orders.id))
    .where(and(gte(orders.orderedOn, from), lte(orders.orderedOn, to)))
    .groupBy(orderItems.description)
    .orderBy(desc(sql`sum(${orderItems.quantity})`), asc(orderItems.description))
    .limit(limit);
  return rows.map((r) => ({ description: r.description, quantity: Number(r.quantity) }));
}

// ---------------------------------------------------------------------------
// Sales of one catalogue product
// ---------------------------------------------------------------------------

export type ProductSalesSummary = {
  units: number;
  revenue: number;
  /** Gross: revenue minus the cost of the pieces sold. Shared expenses are not included. */
  profit: number;
  orders: number;
  /** YYYY-MM-DD of the latest order, null when never sold. */
  lastSoldOn: string | null;
  /** Lines saved with a zero cost; they make the profit look higher than it is. */
  linesWithoutCost: number;
};

export type ProductSalesChannel = { channelId: number; name: string; units: number; revenue: number; profit: number };

export type ProductSaleLine = {
  /** Id of the order line. */
  id: number;
  orderId: string;
  orderedOn: string;
  channel: string;
  quantity: number;
  unitPrice: number;
  unitCost: number;
};

export type ProductSales = {
  summary: ProductSalesSummary;
  byChannel: ProductSalesChannel[];
  lines: Page<ProductSaleLine>;
};

/**
 * Sales history of one product, from the order lines that point at it (price and cost were copied at the time of sale).
 * Totals are summed in SQL; the three queries run in one batch.
 */
export async function getProductSales(
  db: Db,
  productId: number,
  { page = 1, pageSize = 20 }: { page?: number; pageSize?: number } = {},
): Promise<ProductSales> {
  const mine = eq(orderItems.productId, productId);
  const lineProfit = sql`${orderItems.quantity} * (${orderItems.unitPrice} - ${orderItems.unitCost})`;

  // The page is clamped from the line count, which is known only after the first query: fetch the count in the batch
  // and the lines for the requested page; if the page is past the end, re-read the last one.
  const summaryQuery = db
    .select({
      units: sql<string>`coalesce(sum(${orderItems.quantity}), 0)`,
      revenue: sql<string>`coalesce(sum(${lineRevenue}), 0)`,
      profit: sql<string>`coalesce(sum(${lineProfit}), 0)`,
      orders: sql<string>`count(distinct ${orderItems.orderId})`,
      lastSoldOn: max(orders.orderedOn),
      lines: count(),
      linesWithoutCost: sql<string>`count(*) filter (where ${orderItems.unitCost} = 0)`,
    })
    .from(orderItems)
    .innerJoin(orders, eq(orders.id, orderItems.orderId))
    .where(mine);

  const channelQuery = db
    .select({
      channelId: financeOptions.id,
      name: financeOptions.name,
      units: sql<string>`sum(${orderItems.quantity})`,
      revenue: sql<string>`sum(${lineRevenue})`,
      profit: sql<string>`sum(${lineProfit})`,
    })
    .from(orderItems)
    .innerJoin(orders, eq(orders.id, orderItems.orderId))
    .innerJoin(financeOptions, eq(financeOptions.id, orders.channelId))
    .where(mine)
    .groupBy(financeOptions.id, financeOptions.name)
    .orderBy(desc(sql`sum(${lineRevenue})`), asc(financeOptions.name));

  const linesQuery = (current: number) =>
    db
      .select({
        id: orderItems.id,
        orderId: orders.id,
        orderedOn: orders.orderedOn,
        channel: financeOptions.name,
        quantity: orderItems.quantity,
        unitPrice: orderItems.unitPrice,
        unitCost: orderItems.unitCost,
      })
      .from(orderItems)
      .innerJoin(orders, eq(orders.id, orderItems.orderId))
      .innerJoin(financeOptions, eq(financeOptions.id, orders.channelId))
      .where(mine)
      .orderBy(desc(orders.orderedOn), desc(orders.createdAt), desc(orderItems.id))
      .limit(pageSize)
      .offset((Math.max(1, Math.floor(page) || 1) - 1) * pageSize);

  const [[s], channels, rawLines] = await db.batch([summaryQuery, channelQuery, linesQuery(page)]);
  const { pageCount, current } = clampPage(s.lines, page, pageSize);
  // A page past the end would come back empty: read the last page instead.
  const lines = current === Math.max(1, Math.floor(page) || 1) ? rawLines : await linesQuery(current);

  return {
    summary: {
      units: Number(s.units),
      revenue: money(s.revenue),
      profit: money(s.profit),
      orders: Number(s.orders),
      lastSoldOn: s.lastSoldOn,
      linesWithoutCost: Number(s.linesWithoutCost),
    },
    byChannel: channels.map((c) => ({
      channelId: c.channelId,
      name: c.name,
      units: Number(c.units),
      revenue: money(c.revenue),
      profit: money(c.profit),
    })),
    lines: {
      items: lines.map((l) => ({ ...l, unitPrice: money(l.unitPrice), unitCost: money(l.unitCost) })),
      total: s.lines,
      page: current,
      pageCount,
    },
  };
}

// ---------------------------------------------------------------------------
// Expenses
// ---------------------------------------------------------------------------

export type ExpenseInput = {
  /** YYYY-MM-DD */
  spentOn: string;
  categoryId: number;
  description: string;
  /** Decimal string. */
  amount: string;
};

export type ExpenseRecord = ExpenseInput & { id: number };

export type ExpenseListItem = {
  id: number;
  spentOn: string;
  categoryName: string;
  description: string;
  amount: number;
};

export async function listExpenses(db: Db, { page = 1, pageSize = 20 }: { page?: number; pageSize?: number } = {}): Promise<Page<ExpenseListItem>> {
  const [{ total }] = await db.select({ total: count() }).from(expenses);
  const { pageCount, current } = clampPage(total, page, pageSize);

  const rows = await db
    .select({
      id: expenses.id,
      spentOn: expenses.spentOn,
      categoryName: financeOptions.name,
      description: expenses.description,
      amount: expenses.amount,
    })
    .from(expenses)
    .innerJoin(financeOptions, eq(financeOptions.id, expenses.categoryId))
    .orderBy(desc(expenses.spentOn), desc(expenses.id))
    .limit(pageSize)
    .offset((current - 1) * pageSize);

  return { items: rows.map((r) => ({ ...r, amount: money(r.amount) })), total, page: current, pageCount };
}

export async function findExpense(db: Db, id: number): Promise<ExpenseRecord | null> {
  const [row] = await db.select().from(expenses).where(eq(expenses.id, id)).limit(1);
  return row
    ? { id: row.id, spentOn: row.spentOn, categoryId: row.categoryId, description: row.description, amount: row.amount }
    : null;
}

export async function createExpense(db: Db, input: ExpenseInput): Promise<number> {
  const [row] = await db.insert(expenses).values(input).returning({ id: expenses.id });
  return row.id;
}

export async function updateExpense(db: Db, id: number, input: ExpenseInput): Promise<boolean> {
  const updated = await db
    .update(expenses)
    .set({ ...input, updatedAt: new Date() })
    .where(eq(expenses.id, id))
    .returning({ id: expenses.id });
  return updated.length > 0;
}

export async function deleteExpense(db: Db, id: number): Promise<boolean> {
  const deleted = await db.delete(expenses).where(eq(expenses.id, id)).returning({ id: expenses.id });
  return deleted.length > 0;
}

// ---------------------------------------------------------------------------
// Dashboard
// ---------------------------------------------------------------------------

export type Granularity = "day" | "week" | "month";

export type FinanceSeriesPoint = {
  /** First day of the bucket, YYYY-MM-DD. Buckets without activity are missing: the caller fills the gaps. */
  bucket: string;
  income: number;
  itemCost: number;
  expenses: number;
};

/** An order is paid once it is delivered; only paid orders count as earned money. */
const isPaid = eq(orders.status, "delivered");
const isUnpaid = or(isNull(orders.status), ne(orders.status, "delivered"));

export type FinanceSummary = {
  /** Sum of quantity × price of the lines of paid orders. */
  income: number;
  /** Sum of quantity × our unit cost of the lines of paid orders. */
  itemCost: number;
  /** Sum of expenses. */
  expenses: number;
  /** Paid orders of the period. */
  orderCount: number;
  /** Orders not paid yet, over all time: money still owed does not drop out with the period filter. */
  pending: { amount: number; orderCount: number };
  series: FinanceSeriesPoint[];
  byChannel: { name: string; income: number; profit: number }[];
  topItems: { description: string; quantity: number; income: number; profit: number }[];
  expensesByCategory: { name: string; amount: number }[];
};

export async function getFinanceSummary(
  db: Db,
  { from, to, granularity }: { from: string; to: string; granularity: Granularity },
): Promise<FinanceSummary> {
  // `granularity` is interpolated as SQL: only these three words are ever allowed.
  const unit = granularity === "day" ? "day" : granularity === "week" ? "week" : "month";
  const bucketOf = (column: typeof orders.orderedOn | typeof expenses.spentOn) =>
    sql<string>`to_char(date_trunc('${sql.raw(unit)}', ${column}::timestamp), 'YYYY-MM-DD')`;

  const orderRange = and(isPaid, gte(orders.orderedOn, from), lte(orders.orderedOn, to));
  const expenseRange = and(gte(expenses.spentOn, from), lte(expenses.spentOn, to));

  const [salesByBucket, expensesByBucket, orderCounts, byChannel, topItems, expensesByCategory, [unpaid]] = await Promise.all([
    db
      .select({
        bucket: bucketOf(orders.orderedOn),
        income: sql<string>`coalesce(sum(${lineRevenue}), 0)`,
        itemCost: sql<string>`coalesce(sum(${lineCost}), 0)`,
      })
      .from(orders)
      .innerJoin(orderItems, eq(orderItems.orderId, orders.id))
      .where(orderRange)
      .groupBy(sql`1`),
    db
      .select({ bucket: bucketOf(expenses.spentOn), amount: sql<string>`coalesce(sum(${expenses.amount}), 0)` })
      .from(expenses)
      .where(expenseRange)
      .groupBy(sql`1`),
    db.select({ total: count() }).from(orders).where(orderRange),
    db
      .select({
        name: financeOptions.name,
        income: sql<string>`coalesce(sum(${lineRevenue}), 0)`,
        itemCost: sql<string>`coalesce(sum(${lineCost}), 0)`,
      })
      .from(orders)
      .innerJoin(financeOptions, eq(financeOptions.id, orders.channelId))
      .innerJoin(orderItems, eq(orderItems.orderId, orders.id))
      .where(orderRange)
      .groupBy(financeOptions.name)
      .orderBy(desc(sql`sum(${lineRevenue})`)),
    db
      .select({
        description: orderItems.description,
        quantity: sql<string>`sum(${orderItems.quantity})`,
        income: sql<string>`sum(${lineRevenue})`,
        itemCost: sql<string>`sum(${lineCost})`,
      })
      .from(orders)
      .innerJoin(orderItems, eq(orderItems.orderId, orders.id))
      .where(orderRange)
      .groupBy(orderItems.description)
      .orderBy(desc(sql`sum(${lineRevenue})`))
      .limit(5),
    db
      .select({ name: financeOptions.name, amount: sql<string>`coalesce(sum(${expenses.amount}), 0)` })
      .from(expenses)
      .innerJoin(financeOptions, eq(financeOptions.id, expenses.categoryId))
      .where(expenseRange)
      .groupBy(financeOptions.name)
      .orderBy(desc(sql`sum(${expenses.amount})`)),
    db
      .select({
        amount: sql<string>`coalesce(sum(${lineRevenue}), 0)`,
        orderCount: sql<string>`count(distinct ${orders.id})`,
      })
      .from(orders)
      .leftJoin(orderItems, eq(orderItems.orderId, orders.id))
      .where(isUnpaid),
  ]);

  const points = new Map<string, FinanceSeriesPoint>();
  const point = (bucket: string) => {
    let p = points.get(bucket);
    if (!p) points.set(bucket, (p = { bucket, income: 0, itemCost: 0, expenses: 0 }));
    return p;
  };
  for (const r of salesByBucket) Object.assign(point(r.bucket), { income: money(r.income), itemCost: money(r.itemCost) });
  for (const r of expensesByBucket) point(r.bucket).expenses = money(r.amount);

  const series = [...points.values()].sort((a, b) => a.bucket.localeCompare(b.bucket));
  return {
    income: series.reduce((sum, p) => sum + p.income, 0),
    itemCost: series.reduce((sum, p) => sum + p.itemCost, 0),
    expenses: series.reduce((sum, p) => sum + p.expenses, 0),
    orderCount: orderCounts[0]?.total ?? 0,
    pending: { amount: money(unpaid.amount), orderCount: Number(unpaid.orderCount) },
    series,
    byChannel: byChannel.map((r) => ({ name: r.name, income: money(r.income), profit: money(r.income) - money(r.itemCost) })),
    topItems: topItems.map((r) => ({
      description: r.description,
      quantity: Number(r.quantity),
      income: money(r.income),
      profit: money(r.income) - money(r.itemCost),
    })),
    expensesByCategory: expensesByCategory.map((r) => ({ name: r.name, amount: money(r.amount) })),
  };
}

/** Totals per day with activity over all time (paid orders only), oldest first. The caller turns them into running totals. */
export async function getFinanceHistory(db: Db): Promise<FinanceSeriesPoint[]> {
  const [sales, spent] = await Promise.all([
    db
      .select({
        day: orders.orderedOn,
        income: sql<string>`coalesce(sum(${lineRevenue}), 0)`,
        itemCost: sql<string>`coalesce(sum(${lineCost}), 0)`,
      })
      .from(orders)
      .innerJoin(orderItems, eq(orderItems.orderId, orders.id))
      .where(isPaid)
      .groupBy(orders.orderedOn),
    db.select({ day: expenses.spentOn, amount: sql<string>`coalesce(sum(${expenses.amount}), 0)` }).from(expenses).groupBy(expenses.spentOn),
  ]);
  const days = new Map<string, FinanceSeriesPoint>();
  const day = (bucket: string) => {
    let p = days.get(bucket);
    if (!p) days.set(bucket, (p = { bucket, income: 0, itemCost: 0, expenses: 0 }));
    return p;
  };
  for (const r of sales) Object.assign(day(r.day), { income: money(r.income), itemCost: money(r.itemCost) });
  for (const r of spent) day(r.day).expenses = money(r.amount);
  return [...days.values()].sort((a, b) => a.bucket.localeCompare(b.bucket));
}
