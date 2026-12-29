"use client";

import { cn } from "@/lib/utils";
import { CheckIcon, CopyIcon } from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { pageLabel } from "@/lib/notes/source";
import type { SourcedNote } from "@/lib/pieces/queries";
import { sourcesText, type SourceGroup } from "@/lib/pieces/sources";

import { noteFromPiece } from "./gathered-notes";

/** How long "Copied" shows. */
const copiedFor = 2000;

/**
 * Where the essay's gathered notes came from: each source the writer gave a
 * note, A to Z, with the notes under it and their pages, then the notes with
 * no source yet. It opens from the essay's menu, beside any step. The list copies as plain text.
 * Hone only puts the writer's own sources in order; it writes no citation.
 */
export function PieceSources({
  pieceId,
  groups,
  unsourced,
  open,
  onOpenChange,
}: {
  pieceId: string;
  groups: SourceGroup[];
  unsourced: SourcedNote[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [copy, setCopy] = useState<"idle" | "copied" | "failed">("idle");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const statusId = useId();
  useEffect(() => () => clearTimeout(timer.current), []);

  async function copyList() {
    clearTimeout(timer.current);
    try {
      await navigator.clipboard.writeText(sourcesText(groups));
      setCopy("copied");
    } catch {
      setCopy("failed");
    }
    timer.current = setTimeout(() => setCopy("idle"), copiedFor);
  }

  return (
    <Sheet drawerOnPhone open={open} onOpenChange={onOpenChange}>
      <SheetContent className="data-[side=right]:w-full data-[side=right]:sm:max-w-lg">
        <SheetHeader>
          <SheetTitle>Sources</SheetTitle>
          <SheetDescription>Where this atomic essay’s primitives came from, as you gave them.</SheetDescription>
        </SheetHeader>
        <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-4 pb-4">
          {groups.length > 0 && (
            <div className="flex items-center gap-2">
              <Button variant="outline" size="tap" onClick={() => void copyList()} aria-describedby={statusId}>
                {copy === "copied" ? <CheckIcon data-icon="inline-start" /> : <CopyIcon data-icon="inline-start" />}
                Copy sources
              </Button>
              <p id={statusId} aria-live="polite" className="text-xs text-muted-foreground text-pretty">
                {copy === "copied" && "Copied as plain text"}
                {copy === "failed" && <span className="text-destructive">Couldn’t copy. Select the list and copy it instead.</span>}
              </p>
            </div>
          )}
          {groups.map((group) => (
            <SourceSection key={group.source} heading={group.source}>
              {group.notes.map((note) => (
                <NoteRow key={note.id} href={noteFromPiece(note.id, pieceId)} title={note.title} page={note.page} />
              ))}
            </SourceSection>
          ))}
          {unsourced.length > 0 && (
            <SourceSection heading="No source yet" quiet>
              {unsourced.map((note) => (
                <NoteRow key={note.id} href={noteFromPiece(note.id, pieceId)} title={note.title} page={null} />
              ))}
            </SourceSection>
          )}
          {!groups.length && !unsourced.length && (
            <p className="text-sm text-muted-foreground text-pretty">No primitives gathered yet. Gather some, and their sources show here.</p>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}

function SourceSection({ heading, quiet, children }: { heading: string; quiet?: boolean; children: React.ReactNode }) {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-1">
      <h3 id={headingId} className={cn("text-sm text-pretty wrap-anywhere", quiet ? "text-muted-foreground" : "font-medium")}>
        {heading}
      </h3>
      <ul aria-labelledby={headingId} className="-mx-2 flex flex-col gap-px">
        {children}
      </ul>
    </section>
  );
}

function NoteRow({ href, title, page }: { href: string; title: string; page: string | null }) {
  return (
    <li>
      <Link
        href={href}
        className="flex min-h-touch items-center gap-2 rounded-md px-step-2 py-step-2 text-sm outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50 md:min-h-0 md:items-baseline"
      >
        <span className="min-w-0 flex-1 truncate">{title}</span>
        {page && <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{pageLabel(page)}</span>}
      </Link>
    </li>
  );
}
