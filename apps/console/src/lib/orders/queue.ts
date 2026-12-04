import type { OrderListItem } from "@maple-print-lab/db";

/** The list as it will look once a queued order is put at `position`: queued rows reordered and renumbered, others untouched. */
export function moveInQueue(orders: OrderListItem[], id: string, position: number): OrderListItem[] {
  const queued = orders.filter((o) => o.queue);
  const moved = queued.find((o) => o.id === id);
  if (!moved) return orders;
  const next = queued.filter((o) => o !== moved);
  next.splice(position - 1, 0, moved);
  const renumbered = next.map((o, index) => ({ ...o, queue: { position: index + 1, length: next.length } }));
  let slot = 0;
  return orders.map((o) => (o.queue ? renumbered[slot++] : o));
}
