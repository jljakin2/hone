import Link from "next/link";
import { useId } from "react";

import type { VaultShelves as Shelves } from "@/lib/vault/actions";

import { Listing, shelfRows, SummaryList } from "./import-summary";

/**
 * Where the vault's files are now. Hone sorts them by folder by itself
 * (decision 0043), so this only says what it did; there is nothing to press.
 */
export function VaultShelves({ shelves }: { shelves: Shelves }) {
  const headingId = useId();
  const rows = shelves ? shelfRows(shelves.counts) : [];
  // A vault with none of these folders has nothing sorted by them.
  if (!shelves || !rows.length) return null;

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <h2 id={headingId} className="text-sm font-medium text-balance">
          Your vault, sorted
        </h2>
        <p className="text-sm text-muted-foreground text-pretty">
          Hone puts every file where its folder says, by itself. No words are changed, and an export gives the same files back.
        </p>
      </div>
      <SummaryList rows={rows} />
      {shelves.inInbox.length > 0 && (
        <Listing
          title="Tag files and templates in the inbox"
          hint="These were not put away with the others: an atomic essay uses them, they hold an image, or you gave them a kind, tag, source or link of your own. They wait in the inbox for you to file."
        >
          {shelves.inInbox.map(({ id, title }) => (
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
