import { ArrowRightIcon, PenLineIcon } from "lucide-react";
import Link from "next/link";

import { markOf } from "@/components/shell/mark";
import { Rows } from "@/components/shell/row";
import { buttonVariants } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { kindLabels } from "@/lib/notes/kinds";
import type { NoteSummary, RecentNote } from "@/lib/notes/queries";
import type { PieceSummary } from "@/lib/pieces/queries";
import { stepHref, steps } from "@/lib/pieces/step";
import { when } from "@/lib/when";

const stepMarks = ["step-1", "step-2", "step-3", "step-4"] as const;

const moreClass =
  "rounded-sm text-caption text-muted-foreground underline-offset-4 outline-none hover:text-foreground hover:underline focus-visible:ring-3 focus-visible:ring-ring/50";

/** A piece's claim, or a quiet note that it has none, as the essays list shows it. */
function Claim({ claim }: { claim: string }) {
  return claim ? <>{claim}</> : <span className="text-muted-foreground italic">No claim yet</span>;
}

function Section({
  id,
  title,
  more,
  children,
}: {
  id: string;
  title: string;
  more?: { href: string; label: string };
  children: React.ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="flex flex-col">
      <div className="flex h-heading items-center justify-between gap-step-4">
        <h2 id={id} className="text-caption font-medium text-muted-foreground">
          {title}
        </h2>
        {more && (
          <Link href={more.href} className={moreClass}>
            {more.label}
          </Link>
        )}
      </div>
      {children}
    </section>
  );
}

/** The essay last worked on, large, with the one button that goes back to it. */
function Continue({ piece, now }: { piece: PieceSummary | undefined; now: number }) {
  return (
    <section aria-label="Continue" className="flex flex-col gap-step-4 rounded-xl border bg-card p-step-5 text-card-foreground">
      {piece ? (
        <>
          <div className="flex flex-col gap-step-1">
            <h2 className="line-clamp-3 text-title text-balance">
              <Claim claim={piece.claim} />
            </h2>
            <p className="text-ui text-muted-foreground text-pretty">
              {piece.step} · edited <time dateTime={piece.updatedAt}>{when(piece.updatedAt, now)}</time>
            </p>
          </div>
          <Link href={stepHref(piece.id, piece.step)} className={buttonVariants({ className: "w-full sm:w-auto sm:self-start" })}>
            Continue at {piece.step}
            <ArrowRightIcon aria-hidden="true" data-icon="inline-end" />
          </Link>
        </>
      ) : (
        <>
          <p className="text-ui text-muted-foreground text-pretty">
            No atomic essay in progress. Start one from a first guess at what it says.
          </p>
          <Link href="/pieces/new" className={buttonVariants({ className: "w-full sm:w-auto sm:self-start" })}>
            Start an atomic essay
          </Link>
        </>
      )}
    </section>
  );
}

/**
 * Home: where the writer starts work. The essay to continue comes first and
 * loudest, then the other essays in progress, what waits in the inbox, and
 * the notes touched last. Everything else stays in the sidebar.
 */
export function HomeView({
  pieces,
  inbox,
  recent,
  now,
}: {
  /** The essays in progress, the last changed first. */
  pieces: PieceSummary[];
  inbox: { count: number; notes: NoteSummary[] };
  recent: RecentNote[];
  /** The moment the dates are told from. */
  now: number;
}) {
  const [latest, ...others] = pieces;

  return (
    <div className="flex flex-col gap-step-6">
      <Continue piece={latest} now={now} />

      {others.length > 0 && (
        <Section id="home-essays" title="Atomic essays in progress" more={{ href: "/essays", label: "All atomic essays" }}>
          <Rows
            label="Atomic essays in progress"
            now={now}
            margin={false}
            sections={[
              {
                id: "home-essays-rows",
                items: others.map((piece) => ({
                  id: piece.id,
                  href: stepHref(piece.id, piece.step),
                  title: piece.claim,
                  untitled: "No claim yet",
                  mark: stepMarks[steps.indexOf(piece.step)],
                  kind: "Atomic essay",
                  meta: piece.step,
                  at: piece.updatedAt,
                })),
              },
            ]}
          />
        </Section>
      )}

      <Section
        id="home-inbox"
        title={inbox.count ? `Inbox · ${inbox.count} waiting` : "Inbox"}
        more={{ href: "/inbox", label: "Open inbox" }}
      >
        {inbox.notes.length ? (
          <Rows
            label="Inbox"
            now={now}
            margin={false}
            sections={[
              {
                id: "home-inbox-rows",
                items: inbox.notes.map((note) => ({
                  id: note.id,
                  href: `/notes/${note.id}`,
                  title: note.title,
                  mark: "capture",
                  kind: "Capture",
                  at: note.createdAt,
                })),
              },
            ]}
          />
        ) : (
          <p className="flex h-row items-center text-ui text-muted-foreground">Nothing waiting.</p>
        )}
      </Section>

      {recent.length > 0 && (
        <Section id="home-recent" title="Recently touched" more={{ href: "/notecards", label: "All primitives" }}>
          <Rows
            label="Recently touched"
            now={now}
            margin={false}
            sections={[
              {
                id: "home-recent-rows",
                items: recent.map((note) => ({
                  id: note.id,
                  href: `/notes/${note.id}`,
                  title: note.title,
                  mark: markOf({ kind: note.kind }),
                  kind: note.kind ? kindLabels[note.kind] : "Primitive",
                  at: note.updatedAt,
                })),
              },
            ]}
          />
        </Section>
      )}
    </div>
  );
}

/** Home for a writer with nothing yet: one first step, and the two others. */
export function FirstSteps() {
  return (
    <Empty>
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <PenLineIcon aria-hidden="true" strokeWidth={1.5} />
        </EmptyMedia>
        <EmptyTitle>Start with a thought</EmptyTitle>
        <EmptyDescription>Catch what is on your mind. Filed, it becomes a primitive, and atomic essays grow from those.</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <div className="flex flex-wrap justify-center gap-2">
          <Link href="/inbox?new" className={buttonVariants()}>
            New capture
          </Link>
          <Link href="/pieces/new" className={buttonVariants({ variant: "outline" })}>
            Start an atomic essay
          </Link>
        </div>
        <EmptyDescription>
          Already collecting elsewhere? <Link href="/import">Import an Obsidian vault</Link>
        </EmptyDescription>
      </EmptyContent>
    </Empty>
  );
}
