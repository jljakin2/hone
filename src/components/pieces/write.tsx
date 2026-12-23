"use client";

import { ArrowUpRightIcon, FileTextIcon, LightbulbIcon } from "lucide-react";
import Link from "next/link";
import { useId, useState } from "react";

import { buttonVariants } from "@/components/ui/button";
import { noteLine, thingOf } from "@/lib/notes/kinds";
import type { BoardArrow } from "@/lib/pieces/board-order";
import type { BoardCard } from "@/lib/pieces/queries";
import type { Paragraph } from "@/lib/pieces/sentences";
import type { ParagraphPlace } from "@/lib/pieces/write-actions";
import { type Apart, itemKey, readPoints, type WriteItem } from "@/lib/pieces/write-points";
import { cn } from "@/lib/utils";

import { problemText } from "./arrange-order";
import { noteFromPiece } from "./gathered-notes";
import { ParagraphEditor } from "./paragraph-editor";

/** A paragraph as the page gets it: where it lives and what is written. */
export type WriteParagraph = { place: ParagraphPlace; revision: number; paragraph: Paragraph };

type WriteProps = {
  pieceId: string;
  items: WriteItem[];
  cards: BoardCard[];
  arrows: BoardArrow[];
  /** One for every idea and gathered note, by its key, made new where nothing is written yet. */
  paragraphs: Record<string, WriteParagraph>;
  /** Paragraphs whose idea or note has left the piece. */
  gone: WriteParagraph[];
  /** The body of each gathered note, by id. */
  noteBodies: Record<string, string>;
};

const whyApart: Record<Apart["why"], string> = {
  "no-arrows": "On the board, no arrows yet",
  loop: "Caught in a loop of arrows",
  tray: "In the tray",
};

/**
 * The fourth step: the points in the order the writer's arrows set, a free
 * page with a paragraph under each, and the card for the point being written.
 */
export function Write({ pieceId, items, cards, arrows, paragraphs, gone, noteBodies }: WriteProps) {
  const { points, problems, apart, name } = readPoints(items, cards, arrows);
  const first = points[0]?.item ?? apart[0]?.item;
  const [current, setCurrent] = useState(first ? paragraphs[itemKey(first)].place.id : gone[0]?.place.id);
  const currentItem = items.find((item) => paragraphs[itemKey(item)].place.id === current);

  const notes = (
    <div className="flex flex-col gap-2 text-sm">
      {!points.length && (
        <p className="text-muted-foreground text-pretty">
          No order yet. Draw arrows between cards on{" "}
          <Link href={`/pieces/${pieceId}/arrange`} className="underline underline-offset-4">
            Arrange
          </Link>{" "}
          to set it.
        </p>
      )}
      {problems.length > 0 && (
        <ul aria-label="Not set by your arrows" className="flex flex-col gap-2">
          {problems.map((problem, i) => (
            <li key={i} className="rounded-md border border-dashed p-2 text-xs text-muted-foreground">
              {problemText(problem, name)}
            </li>
          ))}
        </ul>
      )}
      {(points.length > 0 || problems.length > 0) && (
        <Link
          href={`/pieces/${pieceId}/arrange`}
          className="text-xs text-muted-foreground underline underline-offset-4 hover:text-foreground"
        >
          Check the order on Arrange
        </Link>
      )}
    </div>
  );

  function editor(entry: WriteParagraph, headingId: string) {
    return (
      <ParagraphEditor
        key={entry.place.id}
        pieceId={pieceId}
        place={entry.place}
        revision={entry.revision}
        initial={entry.paragraph}
        labelledBy={headingId}
        current={current === entry.place.id}
        onFocus={() => setCurrent(entry.place.id)}
      />
    );
  }

  return (
    <div className="grid grid-cols-1 gap-8 lg:grid-cols-[13rem_minmax(0,1fr)] xl:grid-cols-[13rem_minmax(0,1fr)_18rem]">
      <aside aria-label="Points" className="hidden flex-col gap-4 lg:flex">
        <h2 className="text-sm font-medium">Points</h2>
        {points.length > 0 && (
          <ol className="flex flex-col gap-0.5">
            {points.map((point) => {
              const id = paragraphs[itemKey(point.item)].place.id;
              return (
                <li key={id} style={{ paddingInlineStart: `${point.depth}rem` }}>
                  <a
                    href={`#point-${id}`}
                    aria-current={current === id ? "true" : undefined}
                    className="flex items-baseline gap-2 rounded-md px-2 py-1 text-sm text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 aria-[current=true]:bg-accent aria-[current=true]:text-foreground"
                    onClick={(event) => {
                      // Going to a point puts the cursor in its paragraph.
                      // The paragraph's textarea, or the editor once it has taken its place.
                      const field = document.querySelector<HTMLElement>(
                        `#point-${id} [data-slot="markdown-field"] :is(textarea, [contenteditable="true"])`,
                      );
                      if (!field) return;
                      event.preventDefault();
                      field.focus();
                    }}
                  >
                    <span className="min-w-6 shrink-0 text-xs tabular-nums">{point.number}</span>
                    <span className="min-w-0 truncate">{point.item.text}</span>
                  </a>
                </li>
              );
            })}
          </ol>
        )}
        {notes}
      </aside>

      <div className="mx-auto flex w-full max-w-measure min-w-0 flex-col gap-10">
        <div className="lg:hidden">{notes}</div>
        {points.length > 0 && (
          <section aria-label="The page" className="flex flex-col gap-8">
            {points.map((point) => (
              <PointBlock
                key={itemKey(point.item)}
                label={point.number}
                item={point.item}
                pieceId={pieceId}
                noteBody={noteBodies[point.item.id]}
                entry={paragraphs[itemKey(point.item)]}
                editor={editor}
              />
            ))}
          </section>
        )}
        {apart.length > 0 && (
          <section aria-labelledby="not-in-order" className="flex flex-col gap-6 border-t pt-6">
            <div className="flex flex-col gap-1">
              <h2 id="not-in-order" className="text-sm font-medium text-balance">
                Not in the order
              </h2>
              <p className="text-xs text-muted-foreground text-pretty">
                Your arrows don&apos;t place these, so Hone doesn&apos;t either. You can still write under them.
              </p>
            </div>
            {apart.map((one) => (
              <PointBlock
                key={itemKey(one.item)}
                label={whyApart[one.why]}
                item={one.item}
                pieceId={pieceId}
                noteBody={noteBodies[one.item.id]}
                entry={paragraphs[itemKey(one.item)]}
                editor={editor}
              />
            ))}
          </section>
        )}
        {gone.length > 0 && (
          <section aria-labelledby="gone" className="flex flex-col gap-6 border-t pt-6">
            <div className="flex flex-col gap-1">
              <h2 id="gone" className="text-sm font-medium text-balance">
                Written under a card that&apos;s gone
              </h2>
              <p className="text-xs text-muted-foreground text-pretty">
                The idea or primitive was taken out of the atomic essay. What you wrote under it stays here.
              </p>
            </div>
            {gone.map((entry, i) => {
              const headingId = `heading-${entry.place.id}`;
              return (
                <div
                  key={entry.place.id}
                  role="group"
                  aria-labelledby={headingId}
                  id={`point-${entry.place.id}`}
                  className="flex flex-col gap-2"
                >
                  <h3 id={headingId} className="text-sm text-muted-foreground">
                    Paragraph {i + 1}
                  </h3>
                  {editor(entry, headingId)}
                </div>
              );
            })}
          </section>
        )}
      </div>

      <aside aria-label="This point" className="hidden xl:block">
        <div className="sticky top-36 flex flex-col gap-3">
          <h2 className="text-sm font-medium">This point</h2>
          {currentItem ? (
            <CardView item={currentItem} pieceId={pieceId} noteBody={noteBodies[currentItem.id]} />
          ) : (
            <p className="text-sm text-muted-foreground text-pretty">
              {current ? "Its card has left the atomic essay." : "No ideas or primitives in this atomic essay yet."}
            </p>
          )}
        </div>
      </aside>
    </div>
  );
}

function PointBlock({
  label,
  item,
  pieceId,
  noteBody,
  entry,
  editor,
}: {
  label: string;
  item: WriteItem;
  pieceId: string;
  noteBody: string | undefined;
  entry: WriteParagraph;
  editor: (entry: WriteParagraph, headingId: string) => React.ReactNode;
}) {
  const headingId = useId();
  return (
    <div role="group" aria-labelledby={headingId} id={`point-${entry.place.id}`} className="flex scroll-mt-40 flex-col gap-2">
      <h3 id={headingId} className="flex items-baseline gap-2 text-sm">
        <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{label}</span>
        <span className="sr-only">: </span>
        <span className={cn("min-w-0", item.kind === "note" && "font-medium")}>{item.text}</span>
      </h3>
      {/* Below the widest screens the card sits under its point instead of beside the page. */}
      <details className="text-sm xl:hidden">
        <summary className="cursor-pointer text-xs text-muted-foreground">Card</summary>
        <div className="mt-2">
          <CardView item={item} pieceId={pieceId} noteBody={noteBody} />
        </div>
      </details>
      {editor(entry, headingId)}
    </div>
  );
}

/** An idea, or a gathered note with its body, to read while writing. */
function CardView({ item, pieceId, noteBody }: { item: WriteItem; pieceId: string; noteBody: string | undefined }) {
  const Icon = item.kind === "idea" ? LightbulbIcon : FileTextIcon;
  return (
    <article
      aria-label={item.kind === "idea" ? `Idea: ${item.text}` : `${noteLine(item.noteKind)}: ${item.text}`}
      className={cn(
        "flex flex-col gap-2 rounded-lg border bg-card p-3 text-card-foreground",
        item.kind === "note" && "border-s-4 border-s-foreground/70",
      )}
    >
      <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <Icon aria-hidden="true" className="size-3.5 shrink-0" />
        <span className="min-w-0 flex-1">
          {item.kind === "idea" ? "Idea" : noteLine(item.noteKind)}
        </span>
      </div>
      <p className={cn("text-sm", item.kind === "note" && "font-medium")}>{item.text}</p>
      {item.kind === "note" && (
        <>
          {noteBody && (
            <div className="max-h-[50vh] overflow-y-auto text-sm leading-relaxed whitespace-pre-wrap">
              {noteBody}
            </div>
          )}
          <Link
            href={`${noteFromPiece(item.id, pieceId)}&step=write`}
            className={cn(buttonVariants({ variant: "outline", size: "sm" }), "self-start")}
          >
            Open the {thingOf(item.noteKind)}
            <ArrowUpRightIcon data-icon="inline-end" />
          </Link>
        </>
      )}
    </article>
  );
}
