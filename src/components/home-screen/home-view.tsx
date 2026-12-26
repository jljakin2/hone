import Link from "next/link";

import { Rows } from "@/components/shell/row";
import { Button, buttonVariants } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { cn } from "@/lib/utils";
import type { PieceSummary } from "@/lib/pieces/queries";
import { stepHref, steps } from "@/lib/pieces/step";

import { dayInWords, type Days, measures, type Period, periodsOf } from "./days";
import { Drawn } from "./drawn";
import type { Memory } from "./memories";
import { MemoryCard, MemoryCardSkeleton } from "./memory-card";
import { Section } from "./section";
import { YearGrid, YearGridSkeleton } from "./year-grid";

const stepMarks = ["step-1", "step-2", "step-3", "step-4"] as const;

/** Home's parts, down the page. On a phone its words start at the page's edge, with no marks to hang before them. */
export const homeClass = "gap-step-7 max-md:ps-step-4 max-md:pe-step-4 max-md:pt-step-4 md:pt-step-6";

const periodNames = [
  { id: "week", name: "This week" },
  { id: "month", name: "This month" },
  { id: "year", name: "This year" },
] as const;

/** Each measure this week, month and year so far, beside the whole of the one before. Without periods, its place while they are read. */
function Progress({ periods }: { periods?: Period[] }) {
  return (
    <table className="w-full table-fixed border-collapse">
      <caption className="sr-only">What you did this week, this month and this year, beside the ones before</caption>
      <thead>
        <tr className="text-caption text-muted-foreground">
          <td className="w-1/4 md:w-2/5" />
          {periodNames.map(({ id, name }) => (
            <th key={id} scope="col" className="pb-step-2 text-start font-normal">
              {name}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {measures.map(({ id, label }) => {
          const none = periods?.every(({ now, before }) => !now[id] && !before[id]);
          return (
            <tr key={id} className="h-16 border-t md:h-12">
              <th scope="row" className="pe-step-2 text-start text-ui font-normal text-pretty">
                {label}
              </th>
              {none ? (
                <td colSpan={3} className="text-ui text-muted-foreground">
                  None this year or last
                </td>
              ) : (
                periods?.map((period) => (
                  <td key={period.id}>
                    <span className="flex flex-col md:flex-row md:items-baseline md:gap-step-2">
                      <span className={cn("text-title tabular-nums", !period.now[id] && "text-muted-foreground")}>
                        {period.now[id].toLocaleString("en-GB")}
                      </span>
                      <span className="text-caption text-muted-foreground tabular-nums">
                        {period.before[id].toLocaleString("en-GB")} {period.last}
                      </span>
                    </span>
                  </td>
                ))
              )}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

/** Something written around today in an earlier year. */
export type Past = Memory & { day: string; yearsAgo: number };

/** How many from one day stand open. */
const atFirst = 3;

function PastDays({ exact, past }: { exact: boolean; past: Past[] }) {
  const days = [...new Set(past.map(({ day }) => day))];
  return (
    <Section id="home-past" title={exact || !past.length ? "On this day" : "Around this day"}>
      {!past.length && (
        <p className="text-ui text-pretty text-muted-foreground">Nothing written this week in an earlier year.</p>
      )}
      <div className="flex flex-col gap-step-4">
        {days.map((day) => {
          const written = past.filter((item) => item.day === day);
          const [{ yearsAgo }] = written;
          return (
            <div key={day} className="flex flex-col">
              <p className="flex gap-step-2 text-caption text-muted-foreground">
                <span className="font-medium text-foreground">
                  {yearsAgo} {yearsAgo === 1 ? "year" : "years"} ago
                </span>
                <time dateTime={day}>{dayInWords(day)}</time>
              </p>
              {written.slice(0, atFirst).map((item) => (
                <MemoryCard key={item.id} memory={item} />
              ))}
              {written.length > atFirst && (
                <Collapsible>
                  <CollapsibleTrigger render={<Button type="button" variant="muted" size="line" className="-ms-step-2" />}>
                    {written.length - atFirst} more from this day
                  </CollapsibleTrigger>
                  <CollapsibleContent>
                    {written.slice(atFirst).map((item) => (
                      <MemoryCard key={item.id} memory={item} />
                    ))}
                  </CollapsibleContent>
                </Collapsible>
              )}
            </div>
          );
        })}
      </div>
    </Section>
  );
}

const pairClass = "grid gap-x-step-7 gap-y-step-6 md:grid-cols-2";

/**
 * Home: what the writer has done, then what they once wrote. The year of days
 * comes first, then the numbers, then a way back to the essay in progress, if
 * there is one, and old notes to come across again.
 */
export function HomeView({
  days,
  today,
  piece,
  past,
  drawn,
  now,
}: {
  days: Days;
  today: string;
  /** The essay in progress that was changed last. */
  piece: PieceSummary | undefined;
  past: { exact: boolean; found: Past[] };
  drawn: { first: Memory[]; more: boolean };
  /** The moment the essay's date is told from. */
  now: number;
}) {
  return (
    <>
      <YearGrid days={days} today={today} />
      <Progress periods={periodsOf(days, today)} />
      {piece && (
        <Rows
          label="Atomic essay in progress"
          now={now}
          margin={false}
          sections={[
            {
              id: "home-essay",
              items: [
                {
                  id: piece.id,
                  href: stepHref(piece.id, piece.step),
                  title: piece.claim,
                  untitled: "No claim yet",
                  mark: stepMarks[steps.indexOf(piece.step)],
                  kind: "Atomic essay in progress",
                  note: `Continue at ${piece.step}`,
                  at: piece.updatedAt,
                },
              ],
            },
          ]}
        />
      )}
      <div className={pairClass}>
        <PastDays exact={past.exact} past={past.found} />
        {drawn.first.length > 0 && (
          // Read again, the page has drawn again: what was shuffled to before may be gone or renamed by now.
          <Drawn key={drawn.first.map(({ id, title }) => `${id} ${title}`).join()} first={drawn.first} more={drawn.more} />
        )}
      </div>
    </>
  );
}

/** Home's place while it is read: the grid with its days empty, the numbers with none in them, and the old notes' lines. */
export function HomeSkeleton() {
  return (
    <div aria-hidden="true" className="contents">
      <YearGridSkeleton />
      <Progress />
      <div className={pairClass}>
        {["On this day", "From your primitives"].map((title) => (
          <Section key={title} id={title} title={title}>
            <MemoryCardSkeleton />
            <MemoryCardSkeleton />
            <MemoryCardSkeleton />
          </Section>
        ))}
      </div>
    </div>
  );
}

const inlineLink =
  "rounded-sm text-foreground underline underline-offset-4 outline-none hover:decoration-2 focus-visible:ring-3 focus-visible:ring-ring/50 max-md:inline-flex max-md:h-touch max-md:items-center";

/** Home for a writer with nothing yet: one first step, and the two others. */
export function FirstSteps() {
  return (
    <div className="flex flex-col items-start gap-step-3">
      <div className="flex flex-col gap-step-1">
        <h2 className="text-title text-balance">Start with a thought</h2>
        <p className="text-body text-pretty text-muted-foreground">
          Catch what is on your mind. Filed, it becomes a primitive, and atomic essays grow from those.
        </p>
      </div>
      <Link href="/inbox?new" className={buttonVariants({ size: "tap" })}>
        New capture
      </Link>
      <p className="text-ui text-pretty text-muted-foreground">
        Or <Link href="/pieces/new" className={inlineLink}>start an atomic essay</Link>, or{" "}
        <Link href="/import" className={inlineLink}>import an Obsidian vault</Link>.
      </p>
    </div>
  );
}
