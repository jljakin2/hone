"use client";

import { ChevronRightIcon } from "lucide-react";
import Link from "next/link";
import { useSelectedLayoutSegment } from "next/navigation";
import { Fragment } from "react";

const steps = ["Ideas", "Gather", "Arrange", "Write"] as const;

export type Step = (typeof steps)[number];

// Where each step lives under the piece.
const paths: Record<Step, string> = { Ideas: "", Gather: "/gather", Arrange: "/arrange", Write: "/write" };

/** The four steps of a piece, as links the writer moves between freely. */
export function StepBar({ pieceId, current }: { pieceId: string; current: Step }) {
  return (
    <nav aria-label="Steps">
      <ol className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm">
        {steps.map((step, i) => (
            <Fragment key={step}>
              {i > 0 && (
                <li aria-hidden="true" className="text-muted-foreground/60">
                  <ChevronRightIcon className="size-3.5" />
                </li>
              )}
              <li className="flex items-center gap-1.5">
                <span aria-hidden="true" className="text-xs text-muted-foreground tabular-nums">
                  {i + 1}
                </span>
                <Link
                  href={`/pieces/${pieceId}${paths[step]}`}
                  aria-current={step === current ? "step" : undefined}
                  className="rounded-sm border-b-2 border-transparent py-1 text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 aria-[current=step]:border-foreground aria-[current=step]:font-medium aria-[current=step]:text-foreground"
                >
                  {step}
                </Link>
              </li>
            </Fragment>
        ))}
      </ol>
    </nav>
  );
}

/** The step bar inside a piece, with the step the page is on marked. */
export function PieceSteps({ pieceId }: { pieceId: string }) {
  const segment = useSelectedLayoutSegment();
  const current = steps.find((step) => paths[step] === `/${segment}`) ?? "Ideas";
  return <StepBar pieceId={pieceId} current={current} />;
}
