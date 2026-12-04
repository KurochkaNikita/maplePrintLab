export interface QueueRowState {
  /** The row is being dragged or has been picked to be moved. */
  held: boolean;
  /** Place of this row. */
  position: number;
  /** Place the drag started from and the place under the pointer, or null without a drag. */
  from: number | null;
  over: number | null;
}

/** Look of a queued row during a move: the held row is tinted, a line shows on which side of a row the order lands. */
export function queueRowClassName({ held, position, from, over }: QueueRowState): string {
  if (held) return "bg-amber/15";
  if (from === null || over !== position || from === position) return "";
  return position < from ? "[&>*]:shadow-[inset_0_3px_0_0_theme(colors.amber.deep)]" : "[&>*]:shadow-[inset_0_-3px_0_0_theme(colors.amber.deep)]";
}
