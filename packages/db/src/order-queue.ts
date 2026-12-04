/** The print queue: orders with the status "queued", printed from the lowest `queue_position` up. */
import { and, eq, sql } from "drizzle-orm";
import type { Db } from "./client";
import { orders } from "./schema";

const isQueued = eq(orders.status, "queued");

/** Order of the queue; creation time and id settle equal positions. */
const queueSort = sql`${orders.queuePosition}, ${orders.createdAt}, ${orders.id}`;

/** Place of a queued order counted from 1 (null otherwise); gaps left by orders that went to print do not show. */
export const queueNumber = sql<number | null>`case when ${orders.status} = 'queued' then (row_number() over (partition by ${orders.status} order by ${queueSort}))::int end`;

/** How many rows of the result share the status of this one; for a queued order, the length of the queue. */
export const statusGroupSize = sql<number>`(count(*) over (partition by ${orders.status}))::int`;

/** A position after the last queued order, to be written by an insert or update. */
export const queueEnd = sql<number>`(select coalesce(max(${orders.queuePosition}), 0) + 1 from ${orders} where ${orders.status} = 'queued')`;

/** The ids with `id` put at `position` (from 1, kept within the queue), or null when `id` is not among them. */
function reorder(ids: string[], id: string, position: number): string[] | null {
  if (!ids.includes(id)) return null;
  const next = ids.filter((other) => other !== id);
  next.splice(Math.min(ids.length, Math.max(1, position)) - 1, 0, id);
  return next;
}

/** Puts a queued order at a place and renumbers the queue from 1 in one batch. False when the order is not in the queue. */
export async function moveQueuedOrder(db: Db, id: string, position: number): Promise<boolean> {
  const rows = await db.select({ id: orders.id, position: orders.queuePosition }).from(orders).where(isQueued).orderBy(queueSort);
  const next = reorder(
    rows.map((r) => r.id),
    id,
    position,
  );
  if (!next) return false;
  const positions = new Map(rows.map((r) => [r.id, r.position]));
  const [first, ...rest] = next.flatMap((rowId, index) =>
    positions.get(rowId) === index + 1
      ? []
      : [
          db
            .update(orders)
            .set({ queuePosition: index + 1 })
            .where(and(eq(orders.id, rowId), isQueued)),
        ],
  );
  if (first) await db.batch([first, ...rest]);
  return true;
}

/** Takes an order out of the queue into work. False when it is not in the queue. */
export async function startQueuedOrder(db: Db, id: string): Promise<boolean> {
  const started = await db
    .update(orders)
    .set({ status: "in_progress", queuePosition: null, updatedAt: new Date() })
    .where(and(eq(orders.id, id), isQueued))
    .returning({ id: orders.id });
  return started.length > 0;
}
