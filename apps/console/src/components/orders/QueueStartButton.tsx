"use client";

import IconButton from "@/components/IconButton";
import { useT } from "@/components/LocaleProvider";
import { useQueueAction } from "@/hooks/useQueueAction";
import PlayIcon from "@/icons/play.svg";
import { startQueuedOrder } from "@/lib/finance/actions";
import { format } from "@/lib/i18n";

export interface QueueStartButtonProps {
  orderId: string;
  /** What is in the order; tells the buttons of different rows apart. */
  orderName: string;
}

/** Takes the next order of the queue into work. `z-10` keeps it clickable above the row's stretched link. */
export function QueueStartButton({ orderId, orderName }: QueueStartButtonProps) {
  const t = useT().pages.orders.queue;
  const { pending, run } = useQueueAction();

  return (
    <IconButton
      icon={PlayIcon}
      variant="solid"
      className="relative z-10"
      label={format(t.start, { order: orderName })}
      loading={pending}
      onClick={() => run(() => startQueuedOrder(orderId), t.started)}
    />
  );
}

export default QueueStartButton;
