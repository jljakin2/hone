"use client";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

/**
 * Shown where the writer's words were set aside: the saved copy changed
 * somewhere else while these waited on this device, so both are kept. The
 * saved copy is the one on the page; these stay on this device until the
 * writer puts them in its place or lets them go.
 */
export function KeptAside({
  what,
  children,
  onUse,
  onDrop,
}: {
  /** What changed, as the writer calls it: "This paragraph", "The claim". */
  what: string;
  /** The words kept on this device, as plain text. */
  children: React.ReactNode;
  onUse: () => void;
  onDrop: () => void;
}) {
  return (
    <Alert data-slot="kept-aside">
      <AlertTitle>Changed in two places. Both are kept.</AlertTitle>
      <AlertDescription>
        <p className="text-pretty">{what} changed somewhere else while your words waited on this device. The saved copy is shown. Yours are here:</p>
        <div className="max-h-48 overflow-y-auto rounded-md bg-muted px-step-3 py-step-2 text-foreground whitespace-pre-wrap">{children}</div>
        <div className="mt-2 flex flex-wrap gap-1">
          <Button size="sm" variant="outline" onClick={onUse}>
            Use these words
          </Button>
          <Button size="sm" variant="ghost" onClick={onDrop}>
            Keep the saved copy
          </Button>
        </div>
      </AlertDescription>
    </Alert>
  );
}
