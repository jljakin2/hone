import { ArrowRightIcon, PenLineIcon } from "lucide-react";
import Link from "next/link";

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
import { stepHref } from "@/lib/pieces/step";

const dateFormat = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

function Day({ iso }: { iso: string }) {
  return <time dateTime={iso}>{dateFormat.format(new Date(iso))}</time>;
}

const rowClass =
  "-mx-3 flex min-w-0 items-baseline justify-between gap-4 rounded-md px-3 py-2 outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50";
const metaClass = "shrink-0 text-xs text-muted-foreground tabular-nums";
const moreClass = "text-xs text-muted-foreground underline-offset-4 outline-none hover:text-foreground hover:underline focus-visible:ring-3 focus-visible:ring-ring/50 rounded-sm";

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
    <section aria-labelledby={id} className="flex flex-col gap-1">
      <div className="flex items-baseline justify-between gap-4 pb-1">
        <h2 id={id} className="text-sm font-medium text-muted-foreground text-balance">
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
function Continue({ piece }: { piece: PieceSummary | undefined }) {
  return (
    <section aria-label="Continue" className="flex flex-col gap-4 rounded-xl border bg-card p-5 text-card-foreground">
      {piece ? (
        <>
          <div className="flex flex-col gap-1.5">
            <h2 className="line-clamp-3 text-lg font-medium tracking-tight text-balance">
              <Claim claim={piece.claim} />
            </h2>
            <p className="text-sm text-muted-foreground text-pretty">
              {piece.step} · edited <Day iso={piece.updatedAt} />
            </p>
          </div>
          <Link href={stepHref(piece.id, piece.step)} className={buttonVariants({ className: "w-full sm:w-auto sm:self-start" })}>
            Continue at {piece.step}
            <ArrowRightIcon aria-hidden="true" data-icon="inline-end" />
          </Link>
        </>
      ) : (
        <>
          <p className="text-sm text-muted-foreground text-pretty">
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
}: {
  /** The essays in progress, the last changed first. */
  pieces: PieceSummary[];
  inbox: { count: number; notes: NoteSummary[] };
  recent: RecentNote[];
}) {
  const [latest, ...others] = pieces;

  return (
    <div className="flex flex-col gap-10">
      <Continue piece={latest} />

      {others.length > 0 && (
        <Section id="home-essays" title="Atomic essays in progress" more={{ href: "/essays", label: "All atomic essays" }}>
          <ul className="flex flex-col">
            {others.map((piece) => (
              <li key={piece.id}>
                <Link href={stepHref(piece.id, piece.step)} className={rowClass}>
                  <span className="min-w-0 truncate text-sm">
                    <Claim claim={piece.claim} />
                  </span>
                  <span className={metaClass}>
                    {piece.step} · <Day iso={piece.updatedAt} />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </Section>
      )}

      <Section
        id="home-inbox"
        title={inbox.count ? `Inbox · ${inbox.count} waiting` : "Inbox"}
        more={{ href: "/inbox", label: "Open inbox" }}
      >
        {inbox.notes.length ? (
          <ul className="flex flex-col">
            {inbox.notes.map((note) => (
              <li key={note.id}>
                <Link href={`/notes/${note.id}`} className={rowClass}>
                  <span className="min-w-0 truncate text-sm">{note.title}</span>
                  <span className={metaClass}>
                    <Day iso={note.createdAt} />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="py-2 text-sm text-muted-foreground text-pretty">Nothing waiting.</p>
        )}
      </Section>

      {recent.length > 0 && (
        <Section id="home-recent" title="Recently touched" more={{ href: "/notecards", label: "All primitives" }}>
          <ul className="flex flex-col">
            {recent.map((note) => (
              <li key={note.id}>
                <Link href={`/notes/${note.id}`} className={rowClass}>
                  <span className="min-w-0 truncate text-sm">{note.title}</span>
                  <span className={metaClass}>
                    {note.kind && <>{kindLabels[note.kind]} · </>}
                    <Day iso={note.updatedAt} />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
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
