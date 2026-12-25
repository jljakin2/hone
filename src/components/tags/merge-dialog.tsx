"use client";

import { useEffect, useRef, useState } from "react";

import { fileLine, items, number } from "@/components/tags/words";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, CommandShortcut } from "@/components/ui/command";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { countInCommon } from "@/lib/tags/actions";
import type { CountedTag } from "@/lib/tags/queries";

/** The tag being merged, and the tag it goes into once the writer has picked one. */
export type Merging = { source: CountedTag; target: CountedTag | null };

/**
 * Merging one tag into another, in two steps: pick the tag to keep, then read
 * what will happen, in numbers, and say yes. A rename to a name that is taken
 * opens it at the second step.
 */
export function MergeDialog({
  merging,
  tags,
  onChoose,
  onClose,
  onConfirm,
}: {
  merging: Merging | null;
  tags: CountedTag[];
  onChoose: (target: CountedTag | null) => void;
  onClose: () => void;
  /** `total` is how many items the kept tag will be on. */
  onConfirm: (source: CountedTag, target: CountedTag, total: number) => void;
}) {
  return (
    <Dialog
      open={merging !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      {merging && (
        <DialogContent className="sm:max-w-md">
          {merging.target ? (
            <Confirm
              key={merging.target.id}
              source={merging.source}
              target={merging.target}
              onBack={() => onChoose(null)}
              onConfirm={onConfirm}
            />
          ) : (
            <>
              <DialogHeader>
                <DialogTitle className="me-8">
                  <span className="block leading-snug text-balance wrap-anywhere">Merge “{merging.source.name}” into…</span>
                </DialogTitle>
                <DialogDescription className="text-pretty">
                  Everything tagged “{merging.source.name}” takes the tag you pick, and “{merging.source.name}” goes.
                </DialogDescription>
              </DialogHeader>
              <Command label="Tags to merge into" className="-mx-1 w-auto">
                <CommandInput placeholder="Find a tag" aria-label="Find a tag" />
                <CommandList>
                  <CommandEmpty>No tag matches.</CommandEmpty>
                  <CommandGroup>
                    {tags
                      .filter((tag) => tag.id !== merging.source.id)
                      .sort((a, b) => b.items - a.items || a.name.localeCompare(b.name))
                      .map((tag) => (
                        <CommandItem key={tag.id} value={tag.name} onSelect={() => onChoose(tag)}>
                          <span className="truncate">{tag.name}</span>
                          <CommandShortcut>
                            <span className="tracking-normal tabular-nums">{number(tag.items)}</span>
                          </CommandShortcut>
                        </CommandItem>
                      ))}
                  </CommandGroup>
                </CommandList>
              </Command>
            </>
          )}
        </DialogContent>
      )}
    </Dialog>
  );
}

function Confirm({
  source,
  target,
  onBack,
  onConfirm,
}: {
  source: CountedTag;
  target: CountedTag;
  onBack: () => void;
  onConfirm: (source: CountedTag, target: CountedTag, total: number) => void;
}) {
  // How many items carry both; null until it has been counted.
  const [both, setBoth] = useState<number | null>(source.items === 0 || target.items === 0 ? 0 : null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (source.items === 0 || target.items === 0) return;
    let live = true;
    void countInCommon(source.id, target.id).then((count) => {
      if (!live) return;
      if (count === null) setFailed(true);
      else setBoth(count);
    });
    return () => {
      live = false;
    };
  }, [source.id, source.items, target.id, target.items]);

  const moving = both === null ? null : source.items - both;
  const total = moving === null ? null : target.items + moving;
  const counted = total !== null;
  const mergeButton = useRef<HTMLButtonElement>(null);

  // Enter merges, once the numbers are on screen to be read.
  useEffect(() => {
    if (counted) mergeButton.current?.focus();
  }, [counted]);
  const file = fileLine(source, target);

  return (
    <>
      <DialogHeader>
        <DialogTitle className="me-8">
          <span className="block leading-snug text-balance wrap-anywhere">
            Merge “{source.name}” into “{target.name}”?
          </span>
        </DialogTitle>
        <DialogDescription render={<div />} className="flex flex-col gap-2 wrap-anywhere">
          <p className="text-pretty">
            Everything tagged “{source.name}” will be tagged “{target.name}” instead, and “{source.name}” goes.
          </p>
          {/* Held open while the count is read, so the buttons do not move. */}
          <p aria-live="polite" className="min-h-5 text-pretty text-foreground">
            {failed
              ? "The items could not be counted. Close this and try again."
              : moving === null || total === null || both === null
                ? ""
                : source.items === 0
                  ? `Nothing is tagged “${source.name}”, so “${target.name}” stays on ${items(target.items)}.`
                  : moving === 0
                    ? `Everything tagged “${source.name}” already carries “${target.name}”, so it stays on ${items(target.items)}.`
                    : `${items(moving)} ${moving === 1 ? "takes" : "take"} “${target.name}”${
                        both ? `, and ${number(both)} more already ${both === 1 ? "carries" : "carry"} both` : ""
                      }. “${target.name}” will be on ${items(total)}.`}
          </p>
          {file && <p className="text-pretty">{file}</p>}
          <p className="text-pretty">A merge can’t be undone.</p>
        </DialogDescription>
      </DialogHeader>
      <DialogFooter>
        <Button variant="ghost" className="sm:me-auto" onClick={onBack}>
          Pick another tag
        </Button>
        <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
        <Button ref={mergeButton} disabled={total === null} onClick={() => total !== null && onConfirm(source, target, total)}>
          Merge tags
        </Button>
      </DialogFooter>
    </>
  );
}
