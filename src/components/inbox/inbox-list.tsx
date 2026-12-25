"use client";

import { ImageIcon, InboxIcon, LinkIcon, SearchXIcon } from "lucide-react";
import { useState, useSyncExternalStore } from "react";

import { ListEmpty } from "@/components/shell/list-empty";
import { type RowAction, type RowItem, Rows, type RowSection } from "@/components/shell/row";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { urlsIn } from "@/lib/links/preview-text";
import { firstLine } from "@/lib/notes/label";

import { hasAside, isRetrying, onRetrying, refusalOf } from "./capture-store";
import type { Card } from "./pile-context";

/** What a capture is called in the list: the writer's own title, or else their first line. */
export const captureTitle = (card: Card) => card.title.trim() || firstLine(card.body);

/**
 * The inbox in the one list: a row per capture, newest first (decisions 0019
 * and 0045). A row shows the writer's own title, or else their first line,
 * small marks for links and images, and when it was added; the whole row
 * opens it. Each working folder from a vault's inbox is a group under its own
 * name (0039). `children` is the server's pile streaming in, with its
 * placeholder rows.
 */
export function InboxList({
  cards,
  arrived,
  searched,
  onOpen,
  onAdd,
  onClearSearch,
  onRemove,
  actions,
  opening,
  children,
}: {
  /** Deletes a capture the server has. */
  onRemove?: (item: RowItem) => void;
  /** What else a row's menu does: filing the capture. */
  actions?: (item: RowItem) => RowAction[];
  cards: Card[];
  /** Whether the server's pile has come, so an empty inbox can say so. */
  arrived: boolean;
  /** What the list is narrowed to, when nothing matches it. */
  searched?: string;
  /** Opens a row in place of following its link, so a capture just made is saved first. */
  onOpen?: (id: string) => void;
  onAdd: () => void;
  onClearSearch: () => void;
  /** The row being opened, held pressed until its page comes. */
  opening?: string | null;
  children?: React.ReactNode;
}) {
  // Told from now in the browser, where the captures are kept; the server draws none of these rows.
  const [now] = useState(() => Date.now());
  const item = (card: Card): RowItem => ({
    id: card.id,
    href: `/notes/${card.id}`,
    title: captureTitle(card),
    untitled: "Image",
    mark: "capture",
    kind: "Capture",
    note: <CaptureState card={card} opening={opening === card.id} />,
    at: card.createdAt || new Date(now).toISOString(),
    // One the server has not taken yet is opened and finished first.
    removable: !isRetrying(card.id) && refusalOf(card.id) === undefined,
  });
  // Loose captures first, then each working folder brought in from a vault's inbox, by name.
  const names = [...new Set(cards.flatMap((card) => card.group ?? []))].sort((a, b) => a.localeCompare(b));
  const sections: RowSection[] = [
    { id: "loose", items: cards.filter((card) => !card.group).map(item) },
    ...names.map((group, at) => ({ id: `group-${at}`, label: group, items: cards.filter((card) => card.group === group).map(item) })),
  ].filter((section) => section.items.length > 0);

  return (
    <>
      {sections.length > 0 && (
        <Rows label="Inbox" sections={sections} now={now} onOpen={onOpen} onRemove={onRemove} actions={actions} opening={opening} />
      )}
      {arrived &&
        !cards.length &&
        (searched ? (
          <ListEmpty
            icon={<SearchXIcon />}
            title={`Nothing matches “${searched}”`}
            action={
              <Button type="button" onClick={onClearSearch}>
                Clear search
              </Button>
            }
          />
        ) : (
          <ListEmpty
            icon={<InboxIcon />}
            title="Nothing in the inbox"
            action={
              <Button type="button" onClick={onAdd}>
                New capture
                {/* A phone has no N key. */}
                <Kbd aria-hidden="true" tone="primary" className="max-md:hidden">
                  N
                </Kbd>
              </Button>
            }
          >
            A thought caught here waits until you file it.
          </ListEmpty>
        ))}
      {children}
    </>
  );
}

/**
 * The row's one quiet fact: a save that never can go through, or words set
 * aside for a copy changed elsewhere, said where the eye already is;
 * otherwise small marks for what the capture holds. A save still on its way
 * is said once for the page, in the bar.
 */
function CaptureState({ card, opening }: { card: Card; opening: boolean }) {
  const refusal = useSyncExternalStore(onRetrying, () => refusalOf(card.id), () => undefined);
  const aside = useSyncExternalStore(onRetrying, () => hasAside(card.id), () => false);
  if (opening) return "Opening…";
  if (refusal) return <span className="text-destructive">{refusal}</span>;
  if (aside) return "Changed in two places. Both are kept. Open it to choose.";
  const links = urlsIn(card.body).length;
  const images = card.images.length;
  if (!links && !images) return null;
  return (
    <span className="flex items-center gap-step-2">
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
  );
}
