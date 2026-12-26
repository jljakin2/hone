"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

import { useStatus } from "@/components/shell/bar-status";
import { offerUndo, useUndoKey } from "@/components/tags/undo";
import { toast, Toaster, ToastStack } from "@/components/ui/toast";
import { cn } from "@/lib/utils";

/**
 * Where an essay's steps say what was just done and offer to take it back:
 * an idea removed, a sentence taken out, a change that did not save. The
 * essay's bar holds the four steps and has no room for a sentence, so each
 * is a toast at the foot of the screen, and stays through the steps. On the
 * board it stands clear of the tools there, and of a picked card's actions
 * on a phone.
 */
export function EssayToasts() {
  useUndoKey();
  const status = useStatus();
  useEffect(() => {
    if (!status) return;
    const { message, undo, tone } = status;
    const id = undo
      ? offerUndo({ title: message, undo })
      : toast.add({ title: message, timeout: tone === "error" ? 8000 : 3000, priority: tone === "error" ? "high" : "low" });
    return () => toast.close(id);
  }, [status]);
  const board = usePathname().endsWith("/arrange");

  return (
    <Toaster>
      <ToastStack className={cn("self-center", board && "bottom-36 md:bottom-20")} />
    </Toaster>
  );
}
