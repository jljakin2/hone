"use client";

import { CheckIcon } from "lucide-react";
import { useOptimistic, useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import { markPieceDone } from "@/lib/pieces/actions";

/**
 * A plain done mark at the top of a piece: "Mark done" while it is in
 * progress, "Done" with a way to undo it once it is. A done piece is still
 * opened and edited as before; only the lists put it under Done.
 */
export function PieceDone({ pieceId, done }: { pieceId: string; done: boolean }) {
  const [shown, setShown] = useOptimistic(done);
  const [error, setError] = useState<string>();
  const [, startTransition] = useTransition();

  function mark(next: boolean) {
    setError(undefined);
    startTransition(async () => {
      setShown(next);
      // One that never reached the server (offline, a dropped connection) is said like any other that failed.
      const result = await markPieceDone(pieceId, next).catch(() => ({ error: "That didn't save. Try again." }));
      if (result.error) setError(result.error);
    });
  }

  return (
    <div className="flex shrink-0 items-center gap-1 text-xs">
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      {shown && (
        <span className="flex items-center gap-1 px-1 text-muted-foreground">
          <CheckIcon aria-hidden="true" className="size-3" />
          Done
        </span>
      )}
      {/* One button that changes its words, so focus stays on it. */}
      <Button variant="muted" size="xs" aria-label={shown ? "Undo done" : undefined} onClick={() => mark(!shown)}>
        {shown ? "Undo" : "Mark done"}
      </Button>
    </div>
  );
}
