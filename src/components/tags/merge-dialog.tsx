"use client";

import { useEffect, useRef, useState } from "react";

import { alike, found, mergeLine, number } from "@/components/tags/words";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, CommandShortcut } from "@/components/ui/command";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { countInCommon } from "@/lib/tags/actions";
import type { CountedTag } from "@/lib/tags/queries";

/**
 * The tag being merged, and the tag it goes into once the writer has picked
 * one. `typed` is set when a rename to a taken name asked for the merge: the
 * writer did not pick it from a list, so Enter must not confirm it.
 */
export type Merging = { source: CountedTag; target: CountedTag | null; typed?: boolean };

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
        <DialogContent onKeyDownCapture={merging.typed ? swallowHeldEnter : undefined}>
          {merging.target ? (
            <Confirm
              key={merging.target.id}
              source={merging.source}
              target={merging.target}
              typed={merging.typed ?? false}
              onBack={() => onChoose(null)}
              onConfirm={onConfirm}
            />
          ) : (
            <Pick source={merging.source} tags={tags} onChoose={onChoose} />
          )}
        </DialogContent>
      )}
    </Dialog>
  );
}

// When Enter was last pressed anywhere on the page, and the time before that.
let lastEnter = 0;
let enterBefore = 0;
if (typeof window !== "undefined") {
  window.addEventListener(
    "keydown",
    (event) => {
      if (event.key !== "Enter") return;
      enterBefore = lastEnter;
      lastEnter = performance.now();
    },
    true,
  );
}

/**
 * A rename to a taken name opens the dialog on the Enter that saved the name.
 * Enter pressed again and again must not answer a question nobody has read:
 * one Enter counts only after half a second without another.
 */
function swallowHeldEnter(event: React.KeyboardEvent) {
  if (event.key !== "Enter") return;
  if (event.repeat || performance.now() - enterBefore < 500) {
    event.preventDefault();
    event.stopPropagation();
  }
}

/** The other tags, the ones with names like this one's first: they are the likely duplicates. */
function Pick({ source, tags, onChoose }: { source: CountedTag; tags: CountedTag[]; onChoose: (target: CountedTag) => void }) {
  const others = tags
    .filter((tag) => tag.id !== source.id)
    .map((tag) => ({ tag, score: alike(source.name, tag.name) }))
    .sort((a, b) => b.score - a.score || b.tag.items - a.tag.items || a.tag.name.localeCompare(b.tag.name));
  const [typed, setTyped] = useState("");
  // Typed for, the tags are one list, best answer first: the very name always leads and takes Enter.
  const answers = others
    .map((one) => ({ ...one, found: found(one.tag.name, typed) }))
    .filter((one) => one.found > 0)
    .sort((a, b) => b.found - a.found);
  const groups = (
    typed.trim()
      ? [{ heading: "", tags: answers }]
      : [
          { heading: "Similar names", tags: others.filter((one) => one.score > 0) },
          { heading: "Every other tag", tags: others.filter((one) => one.score === 0) },
        ]
  ).filter((group) => group.tags.length > 0);

  return (
    <>
      <DialogHeader>
        <DialogTitle className="me-8">
          <span className="block leading-snug text-balance wrap-anywhere">Merge “{source.name}” into…</span>
        </DialogTitle>
        <DialogDescription>Pick the tag to keep.</DialogDescription>
      </DialogHeader>
      {/* The list is put in order here, so the menu must not sort it again. */}
      <Command label="Tags to merge into" shouldFilter={false} className="-mx-1 w-auto">
        <CommandInput placeholder="Find a tag" aria-label="Find a tag" value={typed} onValueChange={setTyped} />
        <CommandList>
          <CommandEmpty>No tag matches.</CommandEmpty>
          {groups.map((group) => (
            <CommandGroup key={group.heading} heading={groups.length > 1 ? group.heading : undefined}>
              {group.tags.map(({ tag }) => (
                <CommandItem key={tag.id} value={tag.name} onSelect={() => onChoose(tag)}>
                  <span className="truncate">{tag.name}</span>
                  <CommandShortcut>
                    <span className="tracking-normal tabular-nums">{number(tag.items)}</span>
                  </CommandShortcut>
                </CommandItem>
              ))}
            </CommandGroup>
          ))}
        </CommandList>
      </Command>
    </>
  );
}

function Confirm({
  source,
  target,
  typed,
  onBack,
  onConfirm,
}: {
  source: CountedTag;
  target: CountedTag;
  typed: boolean;
  onBack: () => void;
  onConfirm: (source: CountedTag, target: CountedTag, total: number) => void;
}) {
  // How many items carry both; null until it has been counted.
  const [both, setBoth] = useState<number | null>(source.items === 0 || target.items === 0 ? 0 : null);
  const [failed, setFailed] = useState(false);
  const cancel = useRef<HTMLButtonElement>(null);
  const confirm = useRef<HTMLButtonElement>(null);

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

  // Picked from the list, Enter merges once the numbers are there to be read.
  // Asked for by typing a taken name, the Enter that saved the name is still
  // under the finger: the cursor waits on Cancel.
  const counted = both !== null;
  useEffect(() => {
    if (typed) cancel.current?.focus();
    else if (counted) confirm.current?.focus();
  }, [typed, counted]);

  return (
    <>
      <DialogHeader>
        <DialogTitle className="me-8">
          <span className="block leading-snug text-balance wrap-anywhere">
            Merge “{source.name}” into “{target.name}”?
          </span>
        </DialogTitle>
        {/* Held open while the count is read, so the buttons do not move. */}
        <DialogDescription aria-live="polite" className="min-h-10">
          {failed ? "The items could not be counted. Close this and try again." : both === null ? "" : mergeLine(source, target, both)}
        </DialogDescription>
      </DialogHeader>
      <DialogFooter>
        {!typed && (
          <Button variant="ghost" className="sm:me-auto" onClick={onBack}>
            Back
          </Button>
        )}
        <DialogClose ref={cancel} render={<Button variant="outline" />}>
          Cancel
        </DialogClose>
        <Button
          ref={confirm}
          disabled={both === null}
          onClick={() => both !== null && onConfirm(source, target, target.items + source.items - both)}
        >
          Merge tags
        </Button>
      </DialogFooter>
    </>
  );
}
