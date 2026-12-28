"use client";

import { ChevronDownIcon, LibraryIcon, PenLineIcon, PlusIcon, Trash2Icon } from "lucide-react";
import Link from "next/link";
import { useId, useRef, useState } from "react";

import { iconName, icons, KindIcon } from "@/components/shell/icons";
import { Button, buttonVariants } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, CommandSeparator } from "@/components/ui/command";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { sourceTypeLabels, type SourceType } from "@/lib/notes/kinds";
import { sourceMax, sourcePageMax } from "@/lib/notes/note-input";
import type { SourceNote, SourceSummary } from "@/lib/notes/queries";
import { pageLabel } from "@/lib/notes/source";
import { cn } from "@/lib/utils";

import { Picker } from "./picker";

// The owner's order: where most of his sources are comes first.
const groups: { type: SourceType | null; label: string; icon: typeof icons.book }[] = [
  { type: "book", label: sourceTypeLabels.book.many, icon: icons.book },
  { type: "podcast", label: sourceTypeLabels.podcast.many, icon: icons.podcast },
  { type: "article", label: sourceTypeLabels.article.many, icon: icons.article },
  { type: "video", label: sourceTypeLabels.video.many, icon: icons.video },
  { type: "course", label: sourceTypeLabels.course.many, icon: icons.course },
  { type: null, label: "Other sources", icon: icons.source },
];

const mostShown = 60;

/**
 * Where this came from, on the line under the title. A source of the writer's
 * own is named by its title and opens its page; one only written down shows
 * as written. Changing it opens the writer's sources, grouped by what they
 * are, with a field to search them; whatever is typed can be used as written.
 * Nothing is offered that is not one of their sources or what they typed here.
 */
export function SourcePicker({
  source,
  linked,
  page,
  sources,
  onSource,
  onPage,
}: {
  /** The source as the note keeps it: a title or the writer's words. */
  source: string;
  /** The writer's own source it names, if it names one. */
  linked: SourceNote | null;
  page: string;
  sources: SourceSummary[];
  onSource: (source: string, linked: SourceNote | null) => void;
  onPage: (page: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const pageId = useId();
  // The list opens under the source's name, not under the small arrow after it.
  const named = useRef<HTMLSpanElement>(null);

  const typed = query.trim().replace(/\s+/g, " ");
  const holds = (title: string) => title.toLowerCase().includes(typed.toLowerCase());
  const matching = typed ? sources.filter((one) => holds(one.title)) : sources;
  const shown = matching.slice(0, mostShown);
  const exact = sources.some((one) => one.title.toLowerCase() === typed.toLowerCase());

  function pick(next: string, to: SourceNote | null) {
    onSource(next, to);
    setQuery("");
    setOpen(false);
  }

  const change = (next: boolean) => {
    setOpen(next);
    if (!next) setQuery("");
  };

  const list = (
    <div className="flex min-h-0 flex-1 flex-col">
      <Command shouldFilter={false} label="Source" className="min-h-0 flex-1">
        <CommandInput value={query} onValueChange={setQuery} placeholder="Search your sources, or type one…" maxLength={sourceMax} />
        <CommandList className="max-md:max-h-none max-md:flex-1 md:max-h-[min(30rem,55vh)]">
          {!sources.length && !typed && !source && <CommandEmpty>No sources yet. Type one to use it as written.</CommandEmpty>}
          {typed && !matching.length && exact === false && sources.length > 0 && (
            <p className="px-3 pt-3 pb-1 text-xs text-pretty text-muted-foreground">None of your sources match.</p>
          )}
          {!typed && source && (
            <CommandGroup heading="On this">
              <CommandItem value="current" data-checked onSelect={() => change(false)} className="items-start">
                {linked ? <LibraryIcon aria-hidden="true" className="mt-0.5 text-muted-foreground" /> : <PenLineIcon aria-hidden="true" className="mt-0.5 text-muted-foreground" />}
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="wrap-anywhere">{linked ? linked.title : source}</span>
                  {/* The writer's own words for it, when they said more than the source's title. */}
                  {linked && source.toLowerCase() !== linked.title.toLowerCase() && (
                    <span className="text-xs wrap-anywhere text-muted-foreground">Written as “{source}”</span>
                  )}
                </span>
              </CommandItem>
            </CommandGroup>
          )}
          {groups.map(({ type, label, icon: Icon }) => {
            const inGroup = shown.filter((one) => one.type === type);
            if (!inGroup.length) return null;
            return (
              <CommandGroup
                key={label}
                heading={
                  <span className="flex items-center gap-step-2">
                    <Icon aria-hidden="true" className="size-3.5" />
                    {label}
                  </span>
                }
              >
                {inGroup.map((one) => (
                  <CommandItem
                    key={one.id}
                    value={one.id}
                    data-checked={linked?.id === one.id}
                    onSelect={() => pick(one.title, { id: one.id, title: one.title, type: one.type })}
                  >
                    <span className="min-w-0 flex-1 truncate" title={one.title}>
                      {one.title}
                    </span>
                    {one.noteCount > 0 && <span className="text-xs text-muted-foreground tabular-nums">{one.noteCount}</span>}
                  </CommandItem>
                ))}
              </CommandGroup>
            );
          })}
          {matching.length > shown.length && (
            <p className="px-3 py-2 text-xs text-pretty text-muted-foreground">
              {(matching.length - shown.length).toLocaleString("en-GB")} more. Type to narrow them down.
            </p>
          )}
          {typed && !exact && (
            <>
              {shown.length > 0 && <CommandSeparator />}
              <CommandGroup>
                <CommandItem value={`written:${typed}`} onSelect={() => pick(typed, null)} className="items-start">
                  <PenLineIcon aria-hidden="true" className="mt-0.5 text-muted-foreground" />
                  <span className="min-w-0 flex-1 wrap-anywhere">Use “{typed}” as written</span>
                </CommandItem>
              </CommandGroup>
            </>
          )}
        </CommandList>
      </Command>
      {source && (
        <div className="flex flex-col border-t">
          <div className="flex items-center gap-3 px-3 py-2">
            <Label htmlFor={pageId} className="shrink-0">
              Page or place
            </Label>
            <Input
              id={pageId}
              value={page}
              onChange={(event) => onPage(event.target.value)}
              placeholder="42, ch. 3, 1:02:30"
              maxLength={sourcePageMax}
              className="h-7 max-md:h-9"
            />
          </div>
          <div className="border-t p-1">
            <Button variant="danger" size="sm" onClick={() => pick("", null)} className="w-full justify-start max-md:h-11">
              <Trash2Icon data-icon="inline-start" aria-hidden="true" />
              Remove source
            </Button>
          </div>
        </div>
      )}
    </div>
  );

  const where = page.trim() ? pageLabel(page) : "";
  // One opener in every state, so the cursor comes back to it whatever was picked: a source of the
  // writer's own is a link with the opener after it, a written one is its own opener, and none is "Add source".
  const opener = !source ? (
    <Button variant="muted" size="inline" className="-mx-1.5">
      <PlusIcon aria-hidden="true" />
      Add source
    </Button>
  ) : linked ? (
    <ChangeButton />
  ) : (
    <Button variant="muted" size="inline" aria-label={`Source: ${source}. Change`} title={source} className="-mx-1.5 min-w-0 shrink justify-start">
      <KindIcon name="source" className="size-3.5" />
      <Said title={source} where={where} />
      <ChevronDownIcon aria-hidden="true" className="opacity-60" />
    </Button>
  );

  return (
    <span ref={named} className="flex min-w-0 items-center">
      {source && linked && (
        <Link
          key="link"
          href={`/notes/${linked.id}`}
          title={linked.title}
          className={cn(buttonVariants({ variant: "muted", size: "inline" }), "-mx-1.5 min-w-0 shrink justify-start")}
        >
          <KindIcon name={iconName(linked.type, "source")} className="me-step-2 size-3.5" />
          <Said title={linked.title} where={where} underlined />
        </Link>
      )}
      <Picker key="picker" open={open} onOpenChange={change} title="Source" anchor={named} trigger={opener}>
        {list}
      </Picker>
    </span>
  );
}

/** The source's name, cut short where the line ends, and where in it, which never is. */
function Said({ title, where, underlined = false }: { title: string; where: string; underlined?: boolean }) {
  return (
    <span className="flex min-w-0">
      <span className={cn("truncate", underlined && "underline decoration-muted-foreground/40 decoration-from-font underline-offset-4")}>{title}</span>
      {where && <span className="shrink-0 whitespace-pre">, {where}</span>}
    </span>
  );
}

function ChangeButton(props: React.ComponentProps<"button">) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button variant="muted" size="icon-sm" reveal thumb aria-label="Change source" className="relative ms-step-2 max-md:size-9" {...props} />
        }
      >
        <ChevronDownIcon aria-hidden="true" className="opacity-60" />
      </TooltipTrigger>
      <TooltipContent side="bottom">Change source</TooltipContent>
    </Tooltip>
  );
}
