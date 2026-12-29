"use client";

import {
  BookMarkedIcon,
  CircleCheckIcon,
  CircleDashedIcon,
  EllipsisIcon,
  ListOrderedIcon,
  ListTreeIcon,
  NotebookPenIcon,
  PanelRightIcon,
  PlusIcon,
  SearchIcon,
} from "lucide-react";
import Link from "next/link";
import { useSelectedLayoutSegment } from "next/navigation";
import { useOptimistic, useState, useTransition } from "react";

import { iconName, KindIcon } from "@/components/shell/icons";
import { appKeys } from "@/components/command-menu/app-keys";
import { Keys } from "@/components/command-menu/keys";
import { showStatus } from "@/components/shell/bar-status";
import { BarAction } from "@/components/shell/list-controls";
import { togglePanel, usePanel } from "@/components/shell/side-panel";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { markPieceDone } from "@/lib/pieces/actions";
import type { SourcedNote } from "@/lib/pieces/queries";
import type { SourceGroup } from "@/lib/pieces/sources";
import { type Step, stepHref, stepPaths, steps } from "@/lib/pieces/step";
import { cn } from "@/lib/utils";

import { BrainDump, type DumpState } from "./brain-dump";
import { markedEssay } from "./done-moment";
import { essayPanels } from "./essay-panels";
import { OpenPrimitive } from "./open-primitive";
import { PieceSources } from "./piece-sources";

// A step's name takes the room of its heavier form, so the steps keep their places whichever is the current one.
const label = (step: Step) => (
  <span className="grid">
    <span className="col-start-1 row-start-1">{step}</span>
    <span aria-hidden="true" className="invisible col-start-1 row-start-1 font-medium">
      {step}
    </span>
  </span>
);

function useStep(): Step {
  const segment = useSelectedLayoutSegment();
  return steps.find((step) => stepPaths[step] === `/${segment}`) ?? "Ideas";
}

/**
 * The four steps, as the bar's views: links the writer moves between freely,
 * with the one the page is on filled. A dot marks the furthest step the essay
 * has anything in, which is where the writer left off. Without an essay yet,
 * while it loads, the steps hold their places as plain words.
 */
export function EssaySteps({
  pieceId,
  reached,
}: {
  pieceId?: string;
  reached?: Step;
}) {
  const current = useStep();
  return (
    <nav
      aria-label="Steps"
      className="flex shrink-0 items-center md:gap-step-1"
    >
      {steps.map((step) => {
        const mark = step === reached && (
          <>
            <span aria-hidden="true" className="absolute end-1 top-1/2 size-1 -translate-y-2 rounded-full bg-graph-accent" />
            <span className="sr-only">, where you left off</span>
          </>
        );
        return pieceId ? (
          <Link
            key={step}
            href={stepHref(pieceId, step)}
            aria-current={step === current ? "step" : undefined}
            className={cn(buttonVariants({ variant: "tab", size: "bar-tab" }), "relative")}
          >
            <KindIcon name={iconName(step)} className="text-current max-lg:hidden" />
            {label(step)}
            {mark}
          </Link>
        ) : (
          <span
            key={step}
            aria-current={step === current ? "step" : undefined}
            className={cn(buttonVariants({ variant: "tab", size: "bar-tab" }), "relative")}
          >
            <KindIcon name={iconName(step)} className="text-current max-lg:hidden" />
            {label(step)}
          </span>
        );
      })}
    </nav>
  );
}

/** The place of the bar's right end while the essay loads: the step's action and the menu. */
export function EssayActionsSkeleton() {
  return (
    <div aria-hidden="true" className="flex shrink-0 items-center gap-step-1">
      <Skeleton className="size-control max-md:hidden md:w-24" />
      <Skeleton className="size-control max-md:hidden lg:w-24" />
      <span className="size-touch md:size-control" />
    </div>
  );
}

/**
 * The bar's right end on every step of an essay: the step's one action, then
 * a menu with everything else an essay offers. Ideas adds an idea, Gather
 * opens the finder, and Arrange and Write open the panel each has of its own:
 * the order the arrows give, and the outline. The details are on every step.
 */
export function EssayActions({
  pieceId,
  done,
  brainDump,
  groups,
  unsourced,
}: {
  pieceId: string;
  done: boolean;
  brainDump: string;
  groups: SourceGroup[];
  unsourced: SourcedNote[];
}) {
  const step = useStep();
  const panel = usePanel();
  const [shownDone, setShownDone] = useOptimistic(done);
  const [, startTransition] = useTransition();
  const [open, setOpen] = useState<"dump" | "sources" | "primitive" | null>(
    null,
  );
  const [dump, setDump] = useState<DumpState>("saved");

  function mark(next: boolean) {
    showStatus(null);
    const celebrate = markedEssay(pieceId, next);
    startTransition(async () => {
      setShownDone(next);
      // One that never reached the server (offline, a dropped connection) is said like any other that failed.
      const result = await markPieceDone(pieceId, next).catch(() => ({ error: "That didn't save. Try again." }));
      if (result.error) showStatus({ message: result.error, tone: "error" });
      else celebrate();
    });
  }

  // A panel's button, said by what it holds. The key opens and closes the details, and closes whichever is open.
  const toggle = (name: string, label: string, icon: React.ReactNode, className?: string) => (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            type="button"
            data-details-toggle=""
            variant="bar"
            size="bar-panel"
            aria-label={label}
            aria-expanded={panel === name}
            aria-keyshortcuts={name === essayPanels.details || panel === name ? "Meta+Shift+Backslash Control+Shift+Backslash" : undefined}
            onClick={() => togglePanel(name)}
            className={className}
          />
        }
      >
        {icon}
        <span className="max-lg:hidden">{label}</span>
      </TooltipTrigger>
      <TooltipContent side="bottom">
        {panel === name ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}
        {(name === essayPanels.details || panel === name) && <Keys keys={appKeys.details.keys[0]} />}
      </TooltipContent>
    </Tooltip>
  );

  return (
    <div className="flex shrink-0 items-center md:gap-step-1">
      {shownDone && (
        <span data-done={pieceId} className="flex items-center gap-step-1 pe-step-2 text-caption text-muted-foreground max-lg:hidden">
          <CircleCheckIcon
            aria-hidden="true"
            className="size-3.5"
            strokeWidth={1.5}
          />
          Done
        </span>
      )}
      {step === "Ideas" && (
        <BarAction
          tight
          label="New idea"
          icon={<PlusIcon aria-hidden="true" />}
          onClick={() =>
            document.querySelector<HTMLElement>("[data-new-idea]")?.focus()
          }
        />
      )}
      {step === "Gather" && (
        <BarAction
          tight
          label="Add primitives"
          icon={<PlusIcon aria-hidden="true" />}
          onClick={() => togglePanel(essayPanels.finder)}
        />
      )}
      {step === "Arrange" &&
        toggle(
          essayPanels.order,
          "Order",
          <ListOrderedIcon aria-hidden="true" strokeWidth={1.5} />,
        )}
      {step === "Write" &&
        toggle(
          essayPanels.outline,
          "Outline",
          <ListTreeIcon aria-hidden="true" strokeWidth={1.5} />,
        )}
      {/* A phone's bar has no room for it: there it is in the menu. */}
      {toggle(essayPanels.details, "Details", <PanelRightIcon aria-hidden="true" strokeWidth={1.5} />, "max-md:hidden")}

      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              type="button"
              variant="bar"
              size="icon-bar"
              aria-label="More for this atomic essay"
            />
          }
        >
          <EllipsisIcon aria-hidden="true" strokeWidth={1.5} />
          {dump !== "saved" && (
            <>
              <span
                aria-hidden="true"
                data-failing={dump === "failing" || undefined}
                className="absolute end-1.5 top-1.5 size-1.5 rounded-full bg-muted-foreground data-failing:bg-destructive"
              />
              <span className="sr-only">(brain dump not saved yet)</span>
            </>
          )}
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          aria-label="More for this atomic essay"
        >
          <DropdownMenuGroup>
            <DropdownMenuItem onClick={() => mark(!shownDone)}>
              {shownDone ? (
                <CircleDashedIcon aria-hidden="true" />
              ) : (
                <CircleCheckIcon aria-hidden="true" />
              )}
              {shownDone ? "Take back up" : "Mark as done"}
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => togglePanel(essayPanels.details)}>
              <PanelRightIcon aria-hidden="true" />
              {panel === essayPanels.details ? "Hide details" : "Show details"}
            </DropdownMenuItem>
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          <DropdownMenuGroup>
            <DropdownMenuItem onClick={() => setOpen("dump")}>
              <NotebookPenIcon aria-hidden="true" />
              Brain dump
              {dump !== "saved" && (
                <span className="ms-auto text-caption text-muted-foreground">
                  Not saved yet
                </span>
              )}
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => setOpen("sources")}>
              <BookMarkedIcon aria-hidden="true" />
              Sources
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => setOpen("primitive")}>
              <SearchIcon aria-hidden="true" />
              Open a primitive…
            </DropdownMenuItem>
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>

      <BrainDump
        key={pieceId}
        pieceId={pieceId}
        text={brainDump}
        open={open === "dump"}
        onOpenChange={(next) => setOpen(next ? "dump" : null)}
        onState={setDump}
      />
      <PieceSources
        pieceId={pieceId}
        groups={groups}
        unsourced={unsourced}
        open={open === "sources"}
        onOpenChange={(next) => setOpen(next ? "sources" : null)}
      />
      <OpenPrimitive
        pieceId={pieceId}
        open={open === "primitive"}
        onOpenChange={(next) => setOpen(next ? "primitive" : null)}
      />
    </div>
  );
}
