"use client";

import Link from "next/link";
import { useId, useState, useTransition } from "react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { sortImportedNotes, type SortResult } from "@/lib/vault/actions";
import type { ShelfCounts } from "@/lib/vault/shelf-counts";

import { Listing, shelfRows, SummaryList } from "./import-summary";

/**
 * Sorts the notes imported before Hone knew the vault's folders, with no
 * import (decision 0039). The rows are the import's own, before and after.
 */
export function SortNotes({ waiting }: { waiting: ShelfCounts | null }) {
  // Kept from the press: sorting refreshes the page, which then has none waiting.
  const [before, setBefore] = useState<ShelfCounts | null>(null);
  const [result, setResult] = useState<SortResult | null>(null);
  const [sorting, startSorting] = useTransition();
  const headingId = useId();
  const done = result && "counts" in result ? result : null;
  const counts = done?.counts ?? waiting ?? before;
  const rows = counts ? shelfRows(counts) : [];
  // A vault with none of these folders has nothing to sort by.
  if (!rows.length) return null;

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <h2 id={headingId} className="text-sm font-medium text-balance">
          {done ? "Vault sorted" : "Sort what is already here"}
        </h2>
        <p className="text-sm text-muted-foreground text-pretty">
          {done
            ? "Everything is where its folder says. Kinds, tags and sources you set yourself are as you left them."
            : "These came in before Hone read your vault’s folders. Sorting gives each its kind, tags and source, and changes no words."}
        </p>
      </div>
      <SummaryList rows={rows} />
      {result && "error" in result && (
        <Alert variant="destructive">
          <AlertDescription>That didn&apos;t save, and nothing changed. Try again.</AlertDescription>
        </Alert>
      )}
      {!done && (
        <div>
          <Button
            disabled={sorting}
            onClick={() => {
              setBefore(waiting);
              startSorting(async () => {
                setResult(await sortImportedNotes().catch(() => ({ error: "failed" })));
              });
            }}
          >
            {sorting ? "Sorting…" : "Sort these"}
          </Button>
        </div>
      )}
      {done && done.stillNotes.length > 0 && (
        <Listing title="Still primitives" hint="These tag files or templates stay primitives: an atomic essay uses them, they hold an image, or you gave them a kind, tag, source or link of your own.">
          {done.stillNotes.map(({ id, title }) => (
            <li key={id} className="px-4 py-2">
              <Link href={`/notes/${id}`} className="break-words underline-offset-4 hover:underline">
                {title}
              </Link>
            </li>
          ))}
        </Listing>
      )}
    </section>
  );
}
