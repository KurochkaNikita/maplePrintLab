"use client";

import type { OrderListItem } from "@maple-print-lab/db";
import { useOptimistic } from "react";
import { useQueueAction } from "@/hooks/useQueueAction";
import { moveQueuedOrder } from "@/lib/finance/actions";
import { moveInQueue } from "@/lib/orders/queue";

/** The active orders with moves of the queue shown at once, while the server saves them. */
export function useQueueReorder(orders: OrderListItem[]) {
  const { pending, run } = useQueueAction();
  const [rows, applyMove] = useOptimistic(orders, (state, move: { id: string; position: number }) => moveInQueue(state, move.id, move.position));

  const move = (id: string, position: number) => {
    run(
      () => moveQueuedOrder(id, position),
      undefined,
      () => applyMove({ id, position }),
    );
  };

  return { rows, move, saving: pending };
}
