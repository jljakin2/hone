"use client";

import {
  ArrowUpRightIcon,
  ChevronRightIcon,
  FileTextIcon,
  LightbulbIcon,
  SplitIcon,
} from "lucide-react";
import Link from "next/link";
import { useId, useRef, useState } from "react";

import { EmptyAction, ListEmpty } from "@/components/shell/list-empty";
import { SidePanel } from "@/components/shell/side-panel";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { noteLine, thingOf } from "@/lib/notes/kinds";
import type { BoardArrow } from "@/lib/pieces/board-order";
import type { BoardCard } from "@/lib/pieces/queries";
import type { Paragraph } from "@/lib/pieces/sentences";
import type { ParagraphPlace } from "@/lib/pieces/write-actions";
import { type Apart, itemKey, readPoints, type WriteItem } from "@/lib/pieces/write-points";
import { cn } from "@/lib/utils";

import { problemText } from "./arrange-order";
import { ClaimField } from "./claim-field";
import { essayPanels } from "./essay-panels";
import { EssayPage } from "./essay-page";
import { noteFromPiece } from "./gathered-notes";
import { ParagraphEditor } from "./paragraph-editor";

/** A paragraph as the page gets it: where it lives and what is written. */
export type WriteParagraph = { place: ParagraphPlace; paragraph: Paragraph };

type WriteProps = {
  pieceId: string;
  /** The essay's claim, which heads its page. */
  claim: string;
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

/** Puts the cursor in a point's paragraph: its textarea, or the editor once it has taken its place. */
function goTo(placeId: string) {
  const field = document.querySelector<HTMLElement>(
    `#point-${CSS.escape(placeId)} [data-slot="markdown-field"] :is(textarea, [contenteditable="true"])`,
  );
  field?.focus();
  field?.scrollIntoView({
    block: "center",
    behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
      ? "auto"
      : "smooth",
  });
}

/**
 * The fourth step, as a page: the claim, then one paragraph under each point
 * in the order the writer's arrows set, in one column of plain prose. Each
 * point's number waits in the margin and opens its card. Everything else is
 * asked for: a sentence's tries open under it, an order the arrows leave open
 * is one mark by the paragraph concerned, and the outline, with the card for
 * the point being written, is a panel the bar opens.
 */
export function Write({
  pieceId,
  claim,
  items,
  cards,
  arrows,
  paragraphs,
  gone,
  noteBodies,
}: WriteProps) {
  const { points, problems, apart, name } = readPoints(items, cards, arrows);
  const first = points[0]?.item ?? apart[0]?.item;
  const [current, setCurrent] = useState(
    first ? paragraphs[itemKey(first)].place.id : gone[0]?.place.id,
  );
  const currentItem = items.find(
    (item) => paragraphs[itemKey(item)].place.id === current,
  );
  // Which paragraphs have words, to mark the outline; told by each as it changes.
  const [written, setWritten] = useState(
    () =>
      new Set(
        [...Object.values(paragraphs), ...gone]
          .filter((entry) => entry.paragraph.placed.length)
          .map((entry) => entry.place.id),
      ),
  );
  const mark = (id: string, has: boolean) =>
    setWritten((was) => {
      const next = new Set(was);
      if (has) next.add(id);
      else next.delete(id);
      return next;
    });
  // Points the arrows don't place stay folded away under the essay while there is an essay in order and nothing under them.
  const [showApart, setShowApart] = useState(
    () =>
      !points.length ||
      apart.some((one) => written.has(paragraphs[itemKey(one.item)].place.id)),
  );

  // What the arrows leave open, said once, at the paragraph where it happens.
  const placeOf = (cardId: string) => {
    const card = cards.find((one) => one.id === cardId);
    const item =
      card &&
      items.find((one) =>
        one.kind === "idea" ? one.id === card.ideaId : one.id === card.noteId,
      );
    return item && paragraphs[itemKey(item)].place.id;
  };
  const openAt = new Map<string, string[]>();
  for (const problem of problems) {
    const at =
      problem.kind === "branch"
        ? problem.after
        : problem.kind === "join"
          ? problem.at
          : problem.kind === "flows"
            ? problem.starts[0]
            : problem.cards[0];
    const place = at && placeOf(at);
    if (place)
      openAt.set(place, [
        ...(openAt.get(place) ?? []),
        problemText(problem, name),
      ]);
  }

  function editor(
    entry: WriteParagraph,
    headingId: string,
    placeholder?: string,
  ) {
    const open = openAt.get(entry.place.id);
    return (
      <ParagraphEditor
        key={entry.place.id}
        pieceId={pieceId}
        place={entry.place}
        initial={entry.paragraph}
        labelledBy={headingId}
        current={current === entry.place.id}
        onFocus={() => setCurrent(entry.place.id)}
        placeholder={placeholder}
        onWritten={(has) => mark(entry.place.id, has)}
        mark={open && <OrderMark pieceId={pieceId} open={open} />}
      />
    );
  }

  const row = (id: string, label: string, text: string, depth = 0) => (
    <li key={id} style={{ paddingInlineStart: `${depth}rem` }}>
      <Button
        variant="option"
        size="option"
        aria-current={current === id ? "true" : undefined}
        onClick={() => {
          if (
            !showApart &&
            apart.some((one) => paragraphs[itemKey(one.item)].place.id === id)
          )
            setShowApart(true);
          // After the fold opens and a phone's drawer is gone.
          requestAnimationFrame(() => goTo(id));
        }}
      >
        <span
          aria-hidden="true"
          className="flex h-5 w-step-4 shrink-0 items-center justify-center"
        >
          <span
            data-written={written.has(id) || undefined}
            className="size-1.5 rounded-full border border-muted-foreground data-written:bg-muted-foreground"
          />
        </span>
        <span className="min-w-6 shrink-0 text-caption leading-5 text-muted-foreground tabular-nums">
          {label}
        </span>
        <span className="line-clamp-2 min-w-0 flex-1 text-foreground">
          {text}
        </span>
        <span className="sr-only">
          {written.has(id) ? ", written" : ", not written yet"}
        </span>
      </Button>
    </li>
  );

  return (
    <>
      <EssayPage>
        <ClaimField key={pieceId} pieceId={pieceId} claim={claim} />

        <div className="flex flex-col pt-step-5">
          {!points.length && !apart.length && (
            <ListEmpty action={<EmptyAction href={`/pieces/${pieceId}`}>Go to Ideas</EmptyAction>}>
              There is nothing to write under yet. A paragraph starts from an idea or a gathered primitive.
            </ListEmpty>
          )}
          {!points.length && apart.length > 0 && (
            <p className="pb-step-5 text-ui text-muted-foreground text-pretty">
              No order yet. Draw arrows between cards on{" "}
              <Link
                href={`/pieces/${pieceId}/arrange`}
                className="underline underline-offset-4 hover:text-foreground"
              >
                Arrange
              </Link>{" "}
              to set it. You can write under any of them now.
            </p>
          )}
          {points.length > 0 && (
            <section aria-label="The page" className="flex flex-col">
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
            <section
              aria-labelledby="not-in-order"
              className="flex flex-col pt-step-5"
            >
              <h2 id="not-in-order" className="-ms-step-2 flex text-balance">
                <Button
                  variant="quiet"
                  size="tap"
                  aria-expanded={showApart}
                  onClick={() => setShowApart(!showApart)}
                >
                  <ChevronRightIcon
                    aria-hidden="true"
                    data-icon="inline-start"
                    strokeWidth={1.5}
                    className="transition-transform in-aria-expanded:rotate-90 motion-reduce:transition-none"
                  />
                  Not in the order
                  <span aria-hidden="true" className="tabular-nums">
                  {apart.length}
                </span>
                </Button>
              </h2>
              <div hidden={!showApart} className="flex flex-col">
                <p className="pb-step-4 text-ui text-muted-foreground text-pretty">
                  Your arrows don&apos;t place these, so Hone doesn&apos;t
                  either. You can still write under them.
                </p>
                {apart.map((one) => (
                  <PointBlock
                    key={itemKey(one.item)}
                    label={whyApart[one.why]}
                    short="–"
                    item={one.item}
                    pieceId={pieceId}
                    noteBody={noteBodies[one.item.id]}
                    entry={paragraphs[itemKey(one.item)]}
                    editor={editor}
                  />
                ))}
              </div>
            </section>
          )}
          {gone.length > 0 && (
            <section aria-labelledby="gone" className="flex flex-col pt-step-5">
              <h2 id="gone" className="text-ui font-medium text-balance">
                Written under a card that&apos;s gone
              </h2>
              <p className="pb-step-4 text-ui text-muted-foreground text-pretty">
                The idea or primitive was taken out of the atomic essay. What
                you wrote under it stays here.
              </p>
              {gone.map((entry, i) => {
                const headingId = `heading-${entry.place.id}`;
                return (
                  <div
                    key={entry.place.id}
                    role="group"
                    aria-labelledby={headingId}
                    id={`point-${entry.place.id}`}
                    className="flex scroll-mt-24 flex-col"
                  >
                    <h3 id={headingId} className="sr-only">
                      Paragraph {i + 1}
                    </h3>
                    {editor(entry, headingId, "Nothing written here")}
                  </div>
                );
              })}
            </section>
          )}
        </div>
      </EssayPage>

      {/* Beside the column, not in it: the column steps aside for it. */}
      <SidePanel name={essayPanels.outline} title="Outline">
        <nav
          aria-label="Points"
          className="-mx-step-2 flex flex-col gap-step-4"
        >
          {points.length > 0 ? (
            <ol className="flex flex-col">
              {points.map((point) =>
                row(
                  paragraphs[itemKey(point.item)].place.id,
                  point.number,
                  point.item.text,
                  point.depth,
                ),
              )}
            </ol>
          ) : (
            <p className="px-step-2 text-ui text-muted-foreground text-pretty">
              No order yet. The arrows on Arrange set it.
            </p>
          )}
          {apart.length > 0 && (
            <div className="flex flex-col">
              <h3 className="flex h-heading items-center px-step-2 text-caption font-medium text-balance text-muted-foreground">
                Not in the order
              </h3>
              <ul className="flex flex-col">
                {apart.map((one) =>
                  row(
                    paragraphs[itemKey(one.item)].place.id,
                    "–",
                    one.item.text,
                  ),
                )}
              </ul>
            </div>
          )}
        </nav>
        {problems.length > 0 && (
          <ul
            aria-label="Not set by your arrows"
            className="flex flex-col gap-step-2 pt-step-4 text-ui text-muted-foreground"
          >
            {problems.map((problem, i) => (
              <li key={i} className="text-pretty">
                {problemText(problem, name)}
              </li>
            ))}
          </ul>
        )}
        <Link
          href={`/pieces/${pieceId}/arrange`}
          className="pt-step-3 text-ui text-muted-foreground underline underline-offset-4 hover:text-foreground max-md:py-step-3"
        >
          {points.length
            ? "Change the order on Arrange"
            : "Set the order on Arrange"}
        </Link>
        <section
          aria-label="This point"
          className="flex flex-col gap-step-2 pt-step-5"
        >
          <h3 className="flex h-heading items-center text-caption font-medium text-balance text-muted-foreground">
            The card you&apos;re writing under
          </h3>
          {currentItem ? (
            <CardView item={currentItem} pieceId={pieceId} noteBody={noteBodies[currentItem.id]} />
          ) : (
            <p className="text-ui text-muted-foreground text-pretty">
              {current
                ? "Its card has left the atomic essay."
                : "No ideas or primitives in this atomic essay yet."}
            </p>
          )}
        </section>
      </SidePanel>
    </>
  );
}

/** One quiet mark where the arrows leave the order open, explained when it is pointed at, pressed or reached with Tab. */
function OrderMark({ pieceId, open }: { pieceId: string; open: string[] }) {
  const [shown, setShown] = useState(false);
  // Closed with Escape, focus is back on the mark: it stays closed until the writer comes to it again.
  const dismissed = useRef(false);
  return (
    <Popover
      open={shown}
      onOpenChange={(next) => {
        if (!next) dismissed.current = true;
        setShown(next);
      }}
    >
      <PopoverTrigger
        openOnHover
        delay={150}
        render={
          <Button
            variant="quiet"
            size="icon-tap"
            aria-label="The order is open here"
            onFocus={(event) => {
              if (!dismissed.current && event.currentTarget.matches(":focus-visible")) setShown(true);
            }}
            onBlur={() => {
              dismissed.current = false;
            }}
          />
        }
      >
        <SplitIcon aria-hidden="true" strokeWidth={1.5} />
      </PopoverTrigger>
      <PopoverContent side="top" align="start" className="w-80" initialFocus={false}>
        <div className="flex flex-col gap-step-2 text-ui">
          {open.map((text) => (
            <p key={text} className="text-pretty">
              {text}
            </p>
          ))}
          <Link
            href={`/pieces/${pieceId}/arrange`}
            className="self-start rounded-sm text-muted-foreground underline underline-offset-4 hover:text-foreground"
          >
            Check the order on Arrange
          </Link>
        </div>
      </PopoverContent>
    </Popover>
  );
}

function PointBlock({
  label,
  short,
  item,
  pieceId,
  noteBody,
  entry,
  editor,
}: {
  label: string;
  /** What stands in the margin when the label is a sentence, not a number. */
  short?: string;
  item: WriteItem;
  pieceId: string;
  noteBody: string | undefined;
  entry: WriteParagraph;
  editor: (
    entry: WriteParagraph,
    headingId: string,
    placeholder?: string,
  ) => React.ReactNode;
}) {
  const headingId = useId();
  return (
    <div
      role="group"
      aria-labelledby={headingId}
      id={`point-${entry.place.id}`}
      className="relative flex scroll-mt-24 flex-col"
    >
      <h3 id={headingId} className="sr-only">
        {label}: {item.text}
      </h3>
      {/* The point's number, in the margin where the page has one: it opens the card. Narrower, the card is in the outline. */}
      <Popover>
        <PopoverTrigger
          render={
            <Button
              variant="quiet"
              size="margin"
              aria-label={`Card for ${short ? item.text : `point ${label}`}`}
              className="absolute -start-14 top-0 hidden @min-[52rem]/essay:flex"
            />
          }
        >
          {short ?? label}
        </PopoverTrigger>
        <PopoverContent flush side="left" align="start" className="w-80">
          <CardView item={item} pieceId={pieceId} noteBody={noteBody} />
        </PopoverContent>
      </Popover>
      {editor(entry, headingId, item.text)}
    </div>
  );
}

/** An idea, or a gathered note with its body, to read while writing. */
function CardView({ item, pieceId, noteBody }: { item: WriteItem; pieceId: string; noteBody: string | undefined }) {
  const Icon = item.kind === "idea" ? LightbulbIcon : FileTextIcon;
  const words = noteBody ?? "";
  return (
    <article
      aria-label={item.kind === "idea" ? `Idea: ${item.text}` : `${noteLine(item.noteKind)}: ${item.text}`}
      className={cn(
        "flex flex-col gap-step-2 rounded-lg border bg-card p-step-3 text-card-foreground",
        item.kind === "note" && "border-s-4 border-s-foreground/70",
      )}
    >
      <div className="flex items-center gap-step-1 text-caption text-muted-foreground">
        <Icon
          aria-hidden="true"
          className="size-3.5 shrink-0"
          strokeWidth={1.5}
        />
        <span className="min-w-0 flex-1">
          {item.kind === "idea" ? "Idea" : noteLine(item.noteKind)}
        </span>
      </div>
      <p
        className={cn(
          "text-ui text-pretty",
          item.kind === "note" && "font-medium",
        )}
      >
        {item.text}
      </p>
      {item.kind === "note" && (
        <>
          {words && (
            <div className="max-h-[40dvh] overflow-y-auto text-ui leading-relaxed whitespace-pre-wrap">
              {words}
            </div>
          )}
          <Link
            href={`${noteFromPiece(item.id, pieceId)}&step=write`}
            className={cn(buttonVariants({ variant: "outline", size: "tap" }), "self-start")}
          >
            Open the {thingOf(item.noteKind)}
            <ArrowUpRightIcon data-icon="inline-end" />
          </Link>
        </>
      )}
    </article>
  );
}
