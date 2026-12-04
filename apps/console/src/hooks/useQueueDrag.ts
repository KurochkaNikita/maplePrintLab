"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent } from "react";
import { queueRowClassName } from "@/lib/orders/queue-row-class";

/** A queued order and its place. */
export type QueueSpot = { id: string; position: number; length: number };

/** Pointer travel, in pixels, from which a press on a handle is a drag and not a click. */
const DRAG_THRESHOLD = 5;

type Press = { id: string; position: number; x: number; y: number; dragging: boolean; over: number | null };

/**
 * Reordering by the handles of the queue: drag one onto another row; or, without dragging, click a handle and then the
 * handle of the wanted place; or use the arrows, Home and End on a focused handle. Pointer events, so touch works too.
 */
export function useQueueDrag(queuedIds: string[], onMove: (id: string, position: number) => void, disabled: boolean) {
  const press = useRef<Press | null>(null);
  const justDragged = useRef(false);
  const [drag, setDrag] = useState<Press | null>(null);
  const [picked, setPickedId] = useState<string | null>(null);
  // A picked order that has left the queue (taken into work) is not picked any more.
  const pickedId = picked !== null && queuedIds.includes(picked) ? picked : null;

  const cancel = () => {
    press.current = null;
    setDrag(null);
    setPickedId(null);
  };

  const active = drag !== null || pickedId !== null;
  useEffect(() => {
    if (!active) return;
    const onEscape = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") cancel();
    };
    window.addEventListener("keydown", onEscape);
    return () => window.removeEventListener("keydown", onEscape);
  }, [active]);

  const moveTo = (id: string, from: number, to: number) => {
    setPickedId(null);
    if (to !== from) onMove(id, to);
  };

  const handleProps = ({ id, position, length }: QueueSpot) => ({
    onPointerDown: (e: PointerEvent<HTMLButtonElement>) => {
      justDragged.current = false;
      if (disabled || e.button !== 0) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      press.current = { id, position, x: e.clientX, y: e.clientY, dragging: false, over: null };
    },
    onPointerMove: (e: PointerEvent<HTMLButtonElement>) => {
      const current = press.current;
      if (!current || (!current.dragging && Math.hypot(e.clientX - current.x, e.clientY - current.y) < DRAG_THRESHOLD)) return;
      const row = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>("[data-queue-position]");
      press.current = { ...current, dragging: true, over: row ? Number(row.dataset.queuePosition) : null };
      setDrag(press.current);
    },
    onPointerUp: () => {
      const current = press.current;
      press.current = null;
      setDrag(null);
      if (!current?.dragging) return;
      justDragged.current = true;
      if (current.over !== null) moveTo(current.id, current.position, current.over);
    },
    onPointerCancel: cancel,
    onClick: (e: MouseEvent<HTMLButtonElement>) => {
      // The click that ends a drag is not a pick; `detail` is 0 for a click made with the keyboard.
      if (disabled || (justDragged.current && e.detail !== 0)) return;
      if (pickedId === null || pickedId === id) setPickedId(pickedId === id ? null : id);
      else {
        setPickedId(null);
        onMove(pickedId, position);
      }
    },
    onKeyDown: (e: KeyboardEvent<HTMLButtonElement>) => {
      const targets: Record<string, number> = { ArrowUp: position - 1, ArrowDown: position + 1, Home: 1, End: length };
      if (!(e.key in targets)) return;
      e.preventDefault();
      if (!disabled) moveTo(id, position, Math.min(length, Math.max(1, targets[e.key])));
    },
  });

  /** The marker that lets a drag find the row, and the row's look during a move. */
  const rowProps = ({ id, position }: QueueSpot) => ({
    "data-queue-position": position,
    className: queueRowClassName({ held: id === drag?.id || id === pickedId, position, from: drag?.position ?? null, over: drag?.over ?? null }),
  });

  return { handleProps, rowProps, pickedId };
}
