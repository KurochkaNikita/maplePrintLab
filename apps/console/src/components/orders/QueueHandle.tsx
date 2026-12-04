import type { ButtonHTMLAttributes } from "react";
import IconButton from "@/components/IconButton";
import GripIcon from "@/icons/grip.svg";
import { format, type Dictionary } from "@/lib/i18n";

export interface QueueHandleProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children" | "aria-label"> {
  t: Dictionary["pages"]["orders"]["queue"];
  orderId: string;
  /** What is in the order; tells the handles of different rows apart. */
  orderName: string;
  /** Place in the queue, counted from 1. */
  position: number;
  /** The order picked to be moved, if any. */
  pickedId: string | null;
}

/** The place of a queued order with the handle that moves it. `z-10` keeps it above the row's stretched link. */
export function QueueHandle({ t, orderId, orderName, position, pickedId, ...props }: QueueHandleProps) {
  const picked = pickedId === orderId;
  // The name and tooltip say what a click does now.
  const label = !pickedId ? t.handle : picked ? t.cancel : t.drop;

  return (
    <div className="relative z-10 flex items-center gap-1">
      <IconButton
        {...props}
        icon={GripIcon}
        label={format(label, { order: orderName, n: position })}
        variant={picked ? "solid" : "ghost"}
        aria-pressed={picked}
        // `touch-none`: a finger on the handle drags the order instead of scrolling the page.
        className="cursor-grab touch-none select-none active:cursor-grabbing"
      />
      <span className="min-w-6 font-semibold tabular-nums text-charcoal">
        <span aria-hidden="true">{position}</span>
        <span className="visually-hidden">{format(t.position, { n: position })}</span>
      </span>
    </div>
  );
}

export default QueueHandle;
