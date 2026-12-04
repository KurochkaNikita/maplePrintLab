"use client";

import { useTransition } from "react";
import { useT } from "@/components/LocaleProvider";
import { useToast } from "@/hooks/useToast";
import type { QueueResult } from "@/lib/finance/types";

/** Runs a server action of the print queue: tracks that it is running and reports the outcome in a toast. */
export function useQueueAction() {
  const formErrors = useT().pages.finance.formErrors;
  const { notify } = useToast();
  const [pending, startTransition] = useTransition();

  /** `optimistic` updates the screen at once; React drops that update when the action is over. */
  const run = (action: () => Promise<QueueResult>, success?: string, optimistic?: () => void) => {
    if (pending) return;
    startTransition(async () => {
      optimistic?.();
      try {
        const result = await action();
        if (!result.ok) notify("error", formErrors[result.formError]);
        else if (success) notify("success", success);
      } catch {
        notify("error", formErrors.unknown);
      }
    });
  };

  return { pending, run };
}
