"use client";

import { ChevronRightIcon } from "lucide-react";
import Link from "next/link";
import { Fragment } from "react";

import { iconName, KindIcon } from "@/components/shell/icons";
import { type Step, stepHref, steps } from "@/lib/pieces/step";

export type { Step };

const stepClass =
  "rounded-sm border-b-2 border-transparent py-1 text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 aria-[current=step]:border-foreground aria-[current=step]:font-medium aria-[current=step]:text-foreground";

/**
 * The four steps of a piece, in a line. A piece being made has no id yet, and
 * shows them as plain text; a piece that exists has them in its bar instead.
 */
export function StepBar({ pieceId, current }: { pieceId?: string; current: Step }) {
  return (
    <nav aria-label="Steps">
      <ol className="flex flex-wrap items-center gap-x-step-2 gap-y-step-1 text-sm">
        {steps.map((step, i) => (
            <Fragment key={step}>
              {i > 0 && (
                <li aria-hidden="true" className="text-muted-foreground/60">
                  <ChevronRightIcon className="size-3.5" />
                </li>
              )}
              <li className="flex items-center gap-step-2">
                <span aria-hidden="true" className="text-xs text-muted-foreground tabular-nums">
                  {i + 1}
                </span>
                <KindIcon name={iconName(step)} className="size-3.5 max-md:hidden" />
                {pieceId ? (
                  <Link
                    href={stepHref(pieceId, step)}
                    aria-current={step === current ? "step" : undefined}
                    className={stepClass}
                  >
                    {step}
                  </Link>
                ) : (
                  <span aria-current={step === current ? "step" : undefined} className={stepClass}>
                    {step}
                  </span>
                )}
              </li>
            </Fragment>
        ))}
      </ol>
    </nav>
  );
}
