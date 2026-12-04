"use client";

import type { OrderListItem } from "@maple-print-lab/db";
import { useQueueDrag } from "@/hooks/useQueueDrag";
import { useQueueReorder } from "@/hooks/useQueueReorder";

export type QueueOrdering = ReturnType<typeof useQueueOrdering>;

/** Everything the table of active orders needs to reorder the queue: the rows as they are now and the drag handling. */
export function useQueueOrdering(orders: OrderListItem[]) {
  const { rows, move, saving } = useQueueReorder(orders);
  const queued = rows.filter((o) => o.queue);
  const { handleProps, rowProps, pickedId } = useQueueDrag(
    queued.map((o) => o.id),
    move,
    saving,
  );

  const getRowProps = (o: OrderListItem) => (o.queue ? rowProps({ id: o.id, ...o.queue }) : undefined);

  return {
    rows,
    /** With a single queued order there is nothing to reorder. */
    sortable: queued.length > 1,
    pickedId,
    pickedName: queued.find((o) => o.id === pickedId)?.summary,
    handleProps,
    getRowProps,
  };
}
