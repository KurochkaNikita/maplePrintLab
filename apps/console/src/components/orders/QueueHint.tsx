import { format, type Dictionary } from "@/lib/i18n";

export interface QueueHintProps {
  t: Dictionary["pages"]["orders"]["queue"];
  /** Name of the order picked to be moved, if any. */
  pickedName?: string;
}

/** How to reorder the queue, or what to do next while an order is picked; changes are announced. */
export function QueueHint({ t, pickedName }: QueueHintProps) {
  return (
    <p role="status" className="text-sm text-ink">
      {pickedName === undefined ? t.hint : format(t.picked, { order: pickedName })}
    </p>
  );
}

export default QueueHint;
