import OrderStatusIcon from "@/components/orders/OrderStatusIcon";
import QueueStartButton from "@/components/orders/QueueStartButton";
import type { OrderStatus } from "@/lib/finance/order-status";

export interface QueueStatusCellProps {
  orderId: string;
  orderName: string;
  status: OrderStatus;
  /** Translated name of the status. */
  label: string;
  /** First in the print queue: it can be taken into work. */
  next: boolean;
}

/** Status of an open order; the next one to print gets the button that starts it. */
export function QueueStatusCell({ orderId, orderName, status, label, next }: QueueStatusCellProps) {
  return (
    <div className="flex items-center gap-3">
      <OrderStatusIcon status={status} label={label} />
      {next && <QueueStartButton orderId={orderId} orderName={orderName} />}
    </div>
  );
}

export default QueueStatusCell;
