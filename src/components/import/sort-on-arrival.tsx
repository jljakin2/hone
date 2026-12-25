"use client";

import { usePathname, useRouter } from "next/navigation";
import { Activity, useEffect, useRef, useState, useTransition } from "react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { cn } from "@/lib/utils";
import { sortImportedNotes } from "@/lib/vault/actions";

/**
 * Sorts the vault as the page arrives, once, and holds the page back until it
 * has: nothing unsorted is shown. The page is then read again, sorted, with
 * nothing waiting, and is drawn without this. If the sort fails nothing has
 * changed; the page says so and opens as it was, and the next page tries again.
 */
export function SortOnArrival({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  // The graph runs to every edge and has no margin of its own to lend.
  const bare = usePathname() === "/graph";
  const [state, setState] = useState<"sorting" | "sorted" | "failed">("sorting");
  const [, startReading] = useTransition();
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void sortImportedNotes()
      .catch(() => ({ error: "failed" }))
      .then((result) => {
        if ("error" in result) return setState("failed");
        // One step: the page shows only once it has been read again, never as it was before the sort.
        startReading(() => {
          router.refresh();
          setState("sorted");
        });
      });
  }, [router]);

  return (
    <>
      {state === "sorting" && (
        <div role="status" className={cn("flex flex-col gap-1 text-sm", bare && "p-6")}>
          <p className="font-medium text-balance">Sorting your vault…</p>
          <p className="text-muted-foreground text-pretty">
            Each file is going where its folder says: sources, primitives, atomic essays and the inbox. No words change. This happens once.
          </p>
        </div>
      )}
      {state === "failed" && (
        <div className={cn(bare && "absolute inset-x-0 top-16 z-10 px-3")}>
          <Alert variant="destructive">
            <AlertTitle>Your vault could not be sorted</AlertTitle>
            <AlertDescription>
              Nothing was changed, so sources, primitives and atomic essays are not in their places yet. Hone will try again the next time you open a page.
            </AlertDescription>
          </Alert>
        </div>
      )}
      {/* Kept out of sight and asleep while the sort runs: a graph laid out from unsorted notes would keep its places. */}
      <Activity mode={state === "sorting" ? "hidden" : "visible"}>{children}</Activity>
    </>
  );
}
