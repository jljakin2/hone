"use client";

import { ImageIcon, LinkIcon } from "lucide-react";
import Link from "next/link";
import { useSyncExternalStore } from "react";

import { Kbd } from "@/components/ui/kbd";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { urlsIn } from "@/lib/links/preview-text";
import { firstLine } from "@/lib/notes/label";

import { hasAside, onRetrying, refusalOf } from "./capture-store";
import type { Card } from "./pile-context";

const time = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit" });
const dayMonth = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });
const fullDate = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" });
const longDate = new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeStyle: "short" });

const monthYear = new Intl.DateTimeFormat("en-GB", { month: "short", year: "numeric" });

/**
 * When a capture was added: the time today, the day this year, the date
 * before that, which a phone shortens to the month so it is never cut off.
 */
function added(at: Date, now: Date): React.ReactNode {
  if (at.toDateString() === now.toDateString()) return time.format(at);
  if (at.getFullYear() === now.getFullYear()) return dayMonth.format(at);
  return (
    <>
      <span className="md:hidden">{monthYear.format(at)}</span>
      <span className="max-md:hidden">{fullDate.format(at)}</span>
    </>
  );
}

// The marks column and the date column keep their widths on a phone, so the
// words take what is left and nothing scrolls sideways.
const marksWidth = "w-10 md:w-16";
const addedWidth = "w-20 md:w-28";

/**
 * The inbox as a table: one row per capture, newest first (decision 0019).
 * A row shows the writer's own title, or else their first line, small marks
 * for links and images, and when it was added; the whole row opens it. Each
 * working folder from a vault's inbox is a group under its own name (0039).
 * `children` is the server's pile streaming in, with its placeholder rows.
 */
export function InboxTable({
  cards,
  arrived,
  onOpen,
  opening,
  children,
}: {
  cards: Card[];
  /** Whether the server's pile has come, so an empty inbox can say so. */
  arrived: boolean;
  /** Opens a row in place of following its link, so a capture just made is saved first. */
  onOpen?: (id: string) => void;
  /** The row being opened, held pressed until its page comes. */
  opening?: string | null;
  children?: React.ReactNode;
}) {
  const now = new Date();
  // Loose captures first, then each working folder brought in from a vault's inbox, by name.
  const loose = cards.filter((card) => !card.group);
  const names = [...new Set(cards.flatMap((card) => card.group ?? []))].sort((a, b) => a.localeCompare(b));
  const rows = (some: Card[]) =>
    some.map((card) => <InboxRow key={card.id} card={card} now={now} onOpen={onOpen} opening={opening === card.id} />);
  return (
    <Table aria-label="Inbox" layout="fixed">
      {/* The columns' widths, which a fixed table would otherwise take from a header a phone hides. */}
      <colgroup>
        <col />
        <col className={marksWidth} />
        <col className={addedWidth} />
      </colgroup>
      {/* On a phone the rows read as a list, with no header in sight. */}
      <TableHeader className="max-md:sr-only">
        <TableRow variant="still">
          <TableHead>Capture</TableHead>
          <TableHead className={marksWidth}>
            <span className="sr-only">Marks</span>
          </TableHead>
          <TableHead textAlign="end" className={addedWidth}>
            Added
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows(loose)}
        {arrived && !cards.length && (
          <TableRow variant="still">
            <TableCell colSpan={3} textAlign="center" size="message">
              <p className="text-sm text-muted-foreground text-pretty">Nothing in the inbox.</p>
              {/* A phone has no N key; there, Add is the way in. */}
              <p className="mt-1 text-sm text-muted-foreground text-pretty max-md:hidden">
                Press <Kbd>N</Kbd> to catch a thought.
              </p>
              <p className="mt-1 text-sm text-muted-foreground text-pretty md:hidden">Tap Add to catch a thought.</p>
            </TableCell>
          </TableRow>
        )}
        {children}
      </TableBody>
      {names.map((group) => {
        const inGroup = cards.filter((card) => card.group === group);
        return (
          <TableBody key={group}>
            <TableRow variant="still">
              <TableHead scope="rowgroup" colSpan={3} variant="group">
                {group}
                <span className="ms-2 text-xs font-normal text-muted-foreground tabular-nums">{inGroup.length}</span>
              </TableHead>
            </TableRow>
            {rows(inGroup)}
          </TableBody>
        );
      })}
    </Table>
  );
}

function InboxRow({
  card,
  now,
  onOpen,
  opening,
}: {
  card: Card;
  now: Date;
  onOpen?: (id: string) => void;
  opening: boolean;
}) {
  const title = card.title.trim() || firstLine(card.body);
  const links = urlsIn(card.body).length;
  const images = card.images.length;
  const at = card.createdAt ? new Date(card.createdAt) : now;
  return (
    <TableRow data-row={card.id} data-state={opening ? "selected" : undefined} aria-busy={opening || undefined} className="relative">
      <TableCell>
        {/* Stretched over the row, so a click anywhere on it, or Enter, opens the capture. */}
        <Link
          href={`/notes/${card.id}`}
          onClick={(event) => {
            // A new tab or window follows the link as it is.
            if (!onOpen || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
            event.preventDefault();
            onOpen(card.id);
          }}
          className="block truncate outline-none after:absolute after:inset-0 focus-visible:after:ring-3 focus-visible:after:ring-ring/50 focus-visible:after:ring-inset"
        >
          {title || <span className="text-muted-foreground">Image</span>}
        </Link>
        {opening ? <p className="truncate text-xs text-muted-foreground text-pretty">Opening…</p> : <SaveState id={card.id} />}
      </TableCell>
      <TableCell tone="quiet" className={marksWidth}>
        <span className="flex items-center gap-1.5">
          {links > 0 && (
            <>
              <LinkIcon aria-hidden="true" className="size-3.5" strokeWidth={1.5} />
              <span className="sr-only">{links === 1 ? "Has a link" : `Has ${links} links`}</span>
            </>
          )}
          {images > 0 && (
            <>
              <ImageIcon aria-hidden="true" className="size-3.5" strokeWidth={1.5} />
              <span className="sr-only">{images === 1 ? "Has an image" : `Has ${images} images`}</span>
            </>
          )}
        </span>
      </TableCell>
      <TableCell textAlign="end" tone="quiet" className={addedWidth}>
        <time dateTime={card.createdAt || now.toISOString()} title={longDate.format(at)}>
          {added(at, now)}
        </time>
      </TableCell>
    </TableRow>
  );
}

/**
 * A save that never can go through, or words set aside for a copy changed
 * elsewhere, said quietly under the row's words. A save still on its way is
 * said once for the page, in the top bar.
 */
function SaveState({ id }: { id: string }) {
  const refusal = useSyncExternalStore(onRetrying, () => refusalOf(id), () => undefined);
  const aside = useSyncExternalStore(onRetrying, () => hasAside(id), () => false);
  if (refusal) return <p className="truncate text-xs text-destructive">{refusal}</p>;
  if (aside) return <p className="truncate text-xs text-muted-foreground">Changed in two places. Both are kept. Open it to choose.</p>;
  return null;
}

/** The table's place while the pile loads: held still, no animation. */
export function InboxTableSkeleton() {
  return [0, 1, 2].map((row) => (
    <TableRow key={row} aria-hidden="true" variant="still">
      <TableCell colSpan={3}>
        <Skeleton className="h-5 w-2/3" />
      </TableCell>
    </TableRow>
  ));
}
