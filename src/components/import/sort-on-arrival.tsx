"use client";

import { useRouter } from "next/navigation";
import { Activity, useEffect, useRef, useState, useTransition } from "react";

import { LoadingMark } from "@/components/brand/logo";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { sortImportedNotes } from "@/lib/vault/actions";

/**
 * Sorts the vault as the page arrives, once, and holds the page back until it
 * has: nothing unsorted is shown. The page is then read again, sorted, with
 * nothing waiting, and is drawn without this. If the sort fails nothing has
 * changed; the page says only that, not what is unsorted, and the next page
 * tries again.
 */
export function SortOnArrival({ children }: { children: React.ReactNode }) {
  const router = useRouter();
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
        <div role="status" className="flex flex-1 items-center justify-center p-step-5">
          <LoadingMark>
            <p className="text-title text-balance">Sorting your vault…</p>
            <p className="max-w-measure text-body text-pretty text-muted-foreground">
              Each file is going where its folder says: sources, primitives, atomic essays and the inbox. No words change. This happens once.
            </p>
          </LoadingMark>
        </div>
      )}
      {state === "failed" && (
        <div className="p-step-5">
          <Alert variant="destructive">
            <AlertTitle>Your vault could not be sorted</AlertTitle>
            <AlertDescription>
              Nothing was changed, so sources, primitives and atomic essays are not in their places yet. Hone will try again the next time you open a page.
            </AlertDescription>
          </Alert>
        </div>
      )}
      {/* Kept out of sight and asleep until it has been read again, sorted: a graph laid out from unsorted notes would keep its places. */}
      <Activity mode={state === "sorted" ? "visible" : "hidden"}>{children}</Activity>
    </>
  );
}
