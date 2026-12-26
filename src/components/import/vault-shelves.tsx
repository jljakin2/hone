import Link from "next/link";
import { useId } from "react";

import type { VaultShelves as Shelves } from "@/lib/vault/actions";

import { shelfRows, SummaryList } from "./import-summary";
import { Listing } from "./names";

/**
 * Where the vault's files are now, at the foot of the import page once a
 * vault is here. Hone sorts them by folder by itself (decision 0043), so this
 * only says what it did; there is nothing to press.
 */
export function VaultShelves({ shelves }: { shelves: Shelves }) {
  const headingId = useId();
  const rows = shelves ? shelfRows(shelves.counts) : [];
  // A vault with none of these folders has nothing sorted by them.
  if (!shelves || !rows.length) return null;

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-step-4">
      <div className="flex flex-col">
        <h2 id={headingId} className="text-ui font-medium text-balance">
          Your vault, sorted
        </h2>
        <p className="pb-step-2 text-ui text-pretty text-muted-foreground">
          The vault already here, each file where its folder says. No words were changed, and an export gives the same files back.
        </p>
        <SummaryList rows={rows} />
      </div>
      {shelves.inInbox.length > 0 && (
        <Listing
          title="Tag files and templates in the inbox"
          hint="These were not put away with the others: an atomic essay uses them, they hold an image, or you gave them a kind, tag, source or link of your own. They wait in the inbox for you to file."
        >
          {shelves.inInbox.map(({ id, title }) => (
            <li key={id} className="border-t border-dashed py-step-2 first:border-t-0">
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
