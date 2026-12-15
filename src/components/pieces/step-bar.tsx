import { ChevronRightIcon } from "lucide-react";
import { Fragment } from "react";

const steps = ["Ideas", "Gather", "Arrange", "Write"] as const;

export type Step = (typeof steps)[number];

/**
 * The four steps of a piece. Only Ideas is built; the others show where the
 * piece goes next and are marked as not ready yet.
 */
export function StepBar({ current }: { current: Step }) {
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
              {step === current ? (
                <span aria-current="step" className="border-b-2 border-foreground py-1 font-medium">
                  {step}
                </span>
              ) : (
                <span aria-disabled="true" className="cursor-not-allowed py-1 text-muted-foreground/60">
                  {step}
                  <span className="sr-only">, not ready yet</span>
                </span>
              )}
            </li>
          </Fragment>
        ))}
      </ol>
    </nav>
  );
}
