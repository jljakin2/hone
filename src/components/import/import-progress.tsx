import { CheckIcon } from "lucide-react";

import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";
import { size } from "@/lib/vault/files";
import type { ImportPlan } from "@/lib/vault/plan";

import { number } from "./import-summary";

/** What an import brings in, in the order it does. */
export const phases = ["markdown", "links", "sources", "files"] as const;
export type Phase = (typeof phases)[number];

/** How far an import has got: how many of each kind are in, and which it is on. */
export type Progressed = {
  phase: Phase;
  done: Record<Phase, number>;
  /** Bytes of the files sent. */
  bytes: number;
  /** The share of the whole import that is done, from 0 to 1. It only grows. */
  share: number;
  /** Asked to stop: no more files are brought in, and what is in is being tied up. */
  stopping: boolean;
};

export function totalsOf(plan: ImportPlan): Record<Phase, number> {
  return {
    markdown: plan.texts.length + plan.notes.length,
    links: plan.links.length,
    sources: plan.sources.length,
    files: plan.files.length,
  };
}

const names: Record<Phase, string> = {
  markdown: "Markdown files",
  links: "Links",
  sources: "Primitives matched to their sources",
  files: "Images and other files",
};

// How long one of each takes beside the others, so the bar moves at an even
// pace: a hundred Markdown files or two thousand links go in one request, a
// file is a request of its own, and its bytes take the time they take.
const weight: Record<Phase, number> = { markdown: 1, links: 0.05, sources: 0.05, files: 30 };
const bytesPerUnit = 10_000;

/** The share of the whole import that is done, from 0 to 1. */
export function shareOf(plan: ImportPlan, done: Record<Phase, number>, bytes: number): number {
  const totals = totalsOf(plan);
  const cost = (counts: Record<Phase, number>, sent: number) =>
    phases.reduce((sum, phase) => sum + counts[phase] * weight[phase], 0) + sent / bytesPerUnit;
  const all = cost(totals, plan.fileBytes);
  return all ? Math.min(1, cost(done, bytes) / all) : 1;
}

/**
 * One bar for the whole import, then a line for each kind with how many of
 * it are in. The bar only moves forward; the kind being brought in is in the
 * page's own colour and the ones waiting are grey, and one that is finished
 * has a tick, so nothing is said by colour alone.
 */
export function ImportProgress({ plan, progress }: { plan: ImportPlan; progress: Progressed }) {
  const totals = totalsOf(plan);
  const shown = phases.filter((phase) => totals[phase] > 0);
  const at = phases.indexOf(progress.phase);
  return (
    <div className="flex flex-col gap-step-3">
      <Progress value={Math.round(progress.share * 100)} aria-label="Import progress" />
      <ul className="flex flex-col text-ui">
        {shown.map((phase) => {
          const finished = progress.done[phase] >= totals[phase];
          const waiting = !finished && phases.indexOf(phase) > at;
          return (
            <li
              key={phase}
              aria-current={!finished && !waiting ? "step" : undefined}
              className={cn("flex items-baseline gap-x-step-4 py-step-1", waiting && "text-muted-foreground")}
            >
              <span className="flex min-w-0 flex-1 items-center gap-x-step-2 text-pretty">
                {names[phase]}
                {finished && <CheckIcon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />}
              </span>
              <span className="shrink-0 text-end tabular-nums">
                {number(progress.done[phase])} of {number(totals[phase])}
                {finished && <span className="sr-only">, finished</span>}
                {phase === "files" && plan.fileBytes > 0 && (
                  <span className="text-muted-foreground max-md:block">
                    <span className="max-md:hidden"> · </span>
                    {size(progress.bytes)} of {size(plan.fileBytes)}
                  </span>
                )}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
