"use client";

import { ChevronRightIcon } from "lucide-react";
import Link from "next/link";
import { useSelectedLayoutSegment } from "next/navigation";
import { Fragment } from "react";

const steps = ["Ideas", "Gather", "Arrange", "Write"] as const;

export type Step = (typeof steps)[number];

// The steps built so far, and where each one lives under the piece.
const paths: Partial<Record<Step, string>> = { Ideas: "", Gather: "/gather", Arrange: "/arrange" };

/**
 * The four steps of a piece. The built ones are links the writer moves
 * between freely; the others show where the piece goes next and are marked as
 * not ready yet.
 */
export function StepBar({ pieceId, current }: { pieceId: string; current: Step }) {
  return (
    <nav aria-label="Steps">
      <ol className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm">
        {steps.map((step, i) => {
          const path = paths[step];
          return (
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
                {path === undefined ? (
                  <span aria-disabled="true" className="cursor-not-allowed py-1 text-muted-foreground/60">
                    {step}
                    <span className="sr-only">, not ready yet</span>
                  </span>
                ) : (
                  <Link
                    href={`/pieces/${pieceId}${path}`}
                    aria-current={step === current ? "step" : undefined}
                    className="rounded-sm border-b-2 border-transparent py-1 text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 aria-[current=step]:border-foreground aria-[current=step]:font-medium aria-[current=step]:text-foreground"
                  >
                    {step}
                  </Link>
                )}
              </li>
            </Fragment>
          );
        })}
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
