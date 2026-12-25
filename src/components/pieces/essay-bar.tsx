"use client";

import {
  BookMarkedIcon,
  CircleCheckIcon,
  CircleDashedIcon,
  EllipsisIcon,
  ListOrderedIcon,
  ListTreeIcon,
  NotebookPenIcon,
  PlusIcon,
  SearchIcon,
} from "lucide-react";
import Link from "next/link";
import { useRouter, useSelectedLayoutSegment } from "next/navigation";
import { useOptimistic, useState, useTransition } from "react";

import { showStatus } from "@/components/shell/bar-status";
import { BarAction } from "@/components/shell/list-controls";
import { togglePanel, usePanel } from "@/components/shell/side-panel";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { markPieceDone } from "@/lib/pieces/actions";
import type { SourcedNote } from "@/lib/pieces/queries";
import type { SourceGroup } from "@/lib/pieces/sources";
import { type Step, stepHref, stepPaths, steps } from "@/lib/pieces/step";
import { cn } from "@/lib/utils";

import { BrainDump, type DumpState } from "./brain-dump";
import { noteFromPiece } from "./gathered-notes";
import { NoteSearch } from "./open-note";
import { PieceSources } from "./piece-sources";

/** The panels an essay's steps keep until they are asked for, by the name each is opened with. */
export const essayPanels = {
  finder: "essay-finder",
  order: "essay-order",
  outline: "essay-outline",
} as const;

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
      className="flex shrink-0 items-center md:ms-step-2 md:gap-step-1"
    >
      {steps.map((step) => {
        const mark = step === reached && (
          <>
            <span aria-hidden="true" className="absolute end-0.5 top-1/2 size-1 -translate-y-2 rounded-full bg-graph-essay" />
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
            {step}
            {mark}
          </Link>
        ) : (
          <span
            key={step}
            aria-current={step === current ? "step" : undefined}
            className={cn(buttonVariants({ variant: "tab", size: "bar-tab" }), "relative")}
          >
            {step}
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
      <span className="size-touch md:size-control" />
    </div>
  );
}

/**
 * The bar's right end on every step of an essay: the step's one action, then
 * a menu with everything else an essay offers. Ideas adds an idea, Gather
 * opens the finder, and Arrange and Write open the panel each keeps closed:
 * the order the arrows give, and the outline.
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
  const router = useRouter();
  const [shownDone, setShownDone] = useOptimistic(done);
  const [, startTransition] = useTransition();
  const [open, setOpen] = useState<"dump" | "sources" | "primitive" | null>(
    null,
  );
  const [dump, setDump] = useState<DumpState>("saved");

  function mark(next: boolean) {
    showStatus(null);
    startTransition(async () => {
      setShownDone(next);
      const result = await markPieceDone(pieceId, next);
      if (result.error) showStatus({ message: result.error, tone: "error" });
    });
  }

  const toggle = (name: string, label: string, icon: React.ReactNode) => (
    <Button
      type="button"
      variant="bar"
      size="bar-panel"
      aria-label={label}
      aria-expanded={panel === name}
      onClick={() => togglePanel(name)}
    >
      {icon}
      <span className="max-md:hidden">{label}</span>
    </Button>
  );

  return (
    <div className="flex shrink-0 items-center md:gap-step-1">
      {shownDone && (
        <span className="flex items-center gap-step-1 pe-step-2 text-caption text-muted-foreground max-lg:hidden">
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
          label="New idea"
          icon={<PlusIcon aria-hidden="true" />}
          onClick={() =>
            document.querySelector<HTMLElement>("[data-new-idea]")?.focus()
          }
        />
      )}
      {step === "Gather" && (
        <BarAction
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
      <Dialog
        open={open === "primitive"}
        onOpenChange={(next) => setOpen(next ? "primitive" : null)}
      >
        <DialogContent variant="quick">
          <DialogHeader>
            <DialogTitle>Open a primitive</DialogTitle>
            <DialogDescription>
              In case one sparked this atomic essay. It opens with the way back
              here.
            </DialogDescription>
          </DialogHeader>
          <NoteSearch
            label="Open a primitive"
            onPick={(note) => {
              setOpen(null);
              router.push(noteFromPiece(note.id, pieceId));
            }}
          />
        </DialogContent>
      </Dialog>
    </div>
  );
}
