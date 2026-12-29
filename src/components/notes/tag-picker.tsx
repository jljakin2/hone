"use client";

import { PlusIcon, XIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useRef, useState } from "react";

import { KindIcon } from "@/components/shell/icons";
import { linkActions, WithMenu } from "@/components/shell/menu";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useMoves } from "@/lib/motion";
import type { CountedTag, Tag } from "@/lib/notes/queries";

import { cn } from "@/lib/utils";

import { TagList, useNoteTags, useShareTags } from "./note-tags";
import { Picker } from "./picker";

/**
 * The tags on this, as small chips on a quiet line, each opening its tag's
 * page. A chip comes off with its ×, shown when it is pointed at or focused,
 * or with Backspace. The + opens every tag the writer has, with how many
 * things carry each, a field to search them, and a row to create the name
 * typed. A right click on a chip, or a held thumb, opens its menu.
 */
export function TagPicker({
  noteId,
  noteTags,
  allTags,
  onChange,
}: {
  noteId: string;
  noteTags: Tag[];
  allTags: CountedTag[];
  onChange?: (name: string, on: boolean) => void;
}) {
  const note = useNoteTags({ noteId, noteTags, allTags, onChange });
  useShareTags(note);
  const { selected, error } = note;
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const line = useRef<HTMLDivElement>(null);
  useMoves(line);
  const chips = useRef<HTMLUListElement>(null);
  const adder = useRef<HTMLButtonElement>(null);
  const errorId = useId();

  // A chip that goes hands the cursor to the one before it, or to the +.
  function removeFromChip(tag: Tag, at: number) {
    const links = chips.current?.querySelectorAll<HTMLElement>("[data-tag-link]");
    (links?.[at - 1] ?? (links && links.length > 1 ? links[at + 1] : null) ?? adder.current)?.focus();
    note.remove(tag);
  }

  return (
    <div className="flex flex-col gap-1">
      {/* On a phone the chips' rows stand a thumb apart (28px and 16px). */}
      <div ref={line} className="flex flex-wrap items-center gap-step-2 max-md:gap-y-4">
        {selected.length > 0 && (
          <>
          <KindIcon name="tag" className="size-3.5" />
          <ul ref={chips} aria-label="Tags" className="contents">
            {selected.map((tag, at) => (
              <li key={tag.id} data-moves="" className="group/reveal relative flex max-w-full min-w-0 last:me-8 max-md:last:me-10">
                <WithMenu
                  label={`More for ${tag.name}`}
                  groups={[
                    [{ id: "open", label: "Open tag", icon: <KindIcon name="tag" />, onSelect: () => router.push(`/tags/${tag.id}`) }],
                    linkActions(`/tags/${tag.id}`),
                    [
                      {
                        id: "remove",
                        label: "Take off",
                        icon: <XIcon aria-hidden="true" />,
                        keys: "⌫",
                        removes: true,
                        onSelect: () => removeFromChip(tag, at),
                      },
                    ],
                  ]}
                >
                  <Badge
                    variant="tag"
                    render={
                      <Link
                        data-tag-link=""
                        href={`/tags/${tag.id}`}
                        aria-keyshortcuts="Backspace"
                        onKeyDown={(event) => {
                          if (event.key !== "Backspace" && event.key !== "Delete") return;
                          event.preventDefault();
                          removeFromChip(tag, at);
                        }}
                      />
                    }
                  >
                    <span className="truncate">{tag.name}</span>
                  </Badge>
                </WithMenu>
                {/* At the chip's corner, over none of its letters, so showing it moves nothing. A phone takes a tag off in the list, where a thumb fits. */}
                <Button
                  variant="chip"
                  size="icon-xs"
                  reveal
                  aria-label={`Remove ${tag.name}`}
                  onClick={() => removeFromChip(tag, at)}
                  className="absolute -end-1.5 -top-1.5 size-4 max-md:hidden"
                >
                  <XIcon aria-hidden="true" />
                </Button>
              </li>
            ))}
          </ul>
          </>
        )}
        <Picker
          open={open}
          onOpenChange={(next) => {
            setOpen(next);
            if (!next) setQuery("");
          }}
          title="Tags"
          className="w-72"
          trigger={
            selected.length ? (
              // It takes no room of its own, in the room the last chip leaves for it: the two wrap together, and the + never starts a line alone.
              <AddButton ref={adder} aria-describedby={error ? errorId : undefined} className="-ms-8 max-md:-ms-10" />
            ) : (
              <Button ref={adder} variant="muted" size="xs" aria-describedby={error ? errorId : undefined} className="-mx-2 max-md:h-8">
                <PlusIcon data-icon="inline-start" aria-hidden="true" />
                Add tag
              </Button>
            )
          }
        >
          <TagList label="Tags" note={note} query={query} onQuery={setQuery} className="min-h-0 flex-1" listClassName="max-md:max-h-none max-md:flex-1" />
        </Picker>
      </div>
      {error && (
        <p id={errorId} role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

function AddButton({ className, ...props }: React.ComponentProps<"button">) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button variant="muted" size="icon-xs" thumb aria-label="Add a tag" {...props} className={cn("relative max-md:size-8", className)} />
        }
      >
        <PlusIcon aria-hidden="true" />
      </TooltipTrigger>
      <TooltipContent side="bottom">Add a tag</TooltipContent>
    </Tooltip>
  );
}
