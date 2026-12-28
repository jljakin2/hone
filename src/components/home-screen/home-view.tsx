import Link from "next/link";

import { KindIcon } from "@/components/shell/icons";
import { SharedDeletes } from "@/components/library/shared-deletes";
import { HeldCardsSkeleton } from "@/components/shell/cards-skeleton";
import { Rows } from "@/components/shell/row";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { PieceSummary } from "@/lib/pieces/queries";
import { stepHref } from "@/lib/pieces/step";

import { atFirst, type Days, measures, type Period, periodsOf } from "./days";
import { Drawn } from "./drawn";
import type { Memory } from "./memories";
import type { MenuNeeds } from "./memory-cards";
import { type Past, PastDays } from "./past-days";
import { Section } from "./section";
import { YearGrid, YearGridSkeleton } from "./year-grid";

/** Home's parts, down the page. */
export const homeClass = "gap-step-7 max-md:pe-step-4";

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
          <td className="w-1/4 pb-step-2 md:w-2/5">
            <KindIcon name="progress" />
          </td>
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
  ...menu
}: {
  days: Days;
  today: string;
  /** The essay in progress that was changed last. */
  piece: PieceSummary | undefined;
  past: { exact: boolean; found: Past[] };
  drawn: { first: Memory[]; of: number };
} & MenuNeeds) {
  return (
    <>
      <YearGrid days={days} today={today} />
      <Progress periods={periodsOf(days, today)} />
      {piece && (
        <Rows
          label="Atomic essay in progress"
          now={0}
          sections={[
            {
              id: "home-essay",
              items: [
                {
                  id: piece.id,
                  href: stepHref(piece.id, piece.step),
                  title: piece.claim,
                  untitled: "No claim yet",
                  kind: "Atomic essay in progress",
                  note: `Continue at ${piece.step}`,
                },
              ],
            },
          ]}
        />
      )}
      <SharedDeletes>
        <PastDays exact={past.exact} past={past.found} {...menu} />
        {drawn.first.length > 0 && <Drawn first={drawn.first} of={drawn.of} {...menu} />}
      </SharedDeletes>
    </>
  );
}

/** Home's place while it is read: the grid with its days empty, the numbers with none in them, and the old notes' cards. */
export function HomeSkeleton() {
  return (
    <div aria-hidden="true" className="contents">
      <YearGridSkeleton />
      <Progress />
      {([["On this day", "on this day"], ["From your primitives", "primitive"]] as const).map(([title, icon]) => (
        <Section key={title} id={title} title={title} icon={icon}>
          <HeldCardsSkeleton cards={atFirst} />
        </Section>
      ))}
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
