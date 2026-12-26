"use client";

import { HashIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { isEditable } from "@/components/inbox/editable";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Kbd } from "@/components/ui/kbd";
import { byWeight, type GraphTag, type PlacedItem } from "@/lib/graph/graph";
import { cn } from "@/lib/utils";

import { panelClass } from "./map-panels";
import { ShapeMark } from "./shape";

const most = { tags: 3, items: 7, used: 8 };

/** Tags and titles that hold every word typed, those starting with it first. */
function find(items: PlacedItem[], tags: GraphTag[], text: string) {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return { tags: [], items: [] };
  const score = (name: string) => {
    const lower = name.toLowerCase();
    return words.every((word) => lower.includes(word)) ? (lower.startsWith(words[0]) ? 0 : 1) : 2;
  };
  const best = <T,>(all: T[], name: (one: T) => string, order: (a: T, b: T) => number, limit: number) =>
    all
      .map((one) => ({ one, score: score(name(one)) }))
      .filter(({ score }) => score < 2)
      .sort((a, b) => a.score - b.score || order(a.one, b.one))
      .slice(0, limit)
      .map(({ one }) => one);
  return {
    tags: best(
      tags,
      (tag) => tag.name,
      (a, b) => a.name.localeCompare(b.name),
      most.tags,
    ),
    items: best(items, (item) => item.title, byWeight, most.items),
  };
}

/** Finds an item by its title and goes to it, or a tag and keeps what carries it at full strength. F puts the cursor here. */
export function MapSearch({ items, tags, onPick, onTag }: { items: PlacedItem[]; tags: GraphTag[]; onPick: (item: PlacedItem) => void; onTag: (tag: GraphTag) => void }) {
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const tagged = (tag: GraphTag) => items.filter((item) => item.tagIds.includes(tag.id)).length;
  // With nothing typed, the tags used most: where a subject sits on the graph is one press away.
  const empty = text.trim() === "";
  const used =
    open && empty
      ? tags
          .map((tag) => ({ tag, count: tagged(tag) }))
          .filter(({ count }) => count)
          .sort((a, b) => b.count - a.count || a.tag.name.localeCompare(b.tag.name))
          .slice(0, most.used)
          .map(({ tag }) => tag)
      : [];
  const found = open ? (empty ? { tags: used, items: [] } : find(items, tags, text)) : { tags: [], items: [] };

  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== "f" || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
      if (isEditable(event.target) || document.querySelector('[role="dialog"], [role="alertdialog"], [role="menu"]')) return;
      event.preventDefault();
      input.current?.select();
    };
    window.addEventListener("keydown", press);
    return () => window.removeEventListener("keydown", press);
  }, []);

  const done = () => {
    setOpen(false);
    setText("");
  };
  const searching = open && (!empty || used.length > 0);
  return (
    <div
      // The whole pill takes the press, so a thumb need not find the line of type inside it.
      onPointerDown={(event) => {
        if (event.target instanceof Element && event.target.closest("input, [role=option], [role=listbox]")) return;
        event.preventDefault();
        input.current?.focus();
      }}
      className={cn(panelClass, "relative min-w-0 flex-1 p-1 sm:w-72 sm:flex-none")}
    >
      <Command
        variant="inline"
        shouldFilter={false}
        vimBindings={false}
        label="Find on the graph"
        onKeyDown={(event) => {
          if (event.key !== "Escape") return;
          // The first Escape is the field's own; the graph's comes after.
          event.stopPropagation();
          setOpen(false);
          input.current?.blur();
        }}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
        }}
      >
        <CommandInput
          variant="inline"
          ref={input}
          value={text}
          onValueChange={(value) => {
            setText(value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          placeholder="Find a title or tag"
          className="max-sm:h-11"
        />
        {!text && <Kbd className="absolute end-2.5 top-1/2 -translate-y-1/2 max-md:hidden">F</Kbd>}
        {searching && (
          <div className={cn(panelClass, "absolute inset-x-0 top-full z-20 mt-2 p-1 sm:w-88")}>
            <CommandList>
              <CommandEmpty>No title or tag matches</CommandEmpty>
              {found.tags.length > 0 && (
                <CommandGroup heading={empty ? "Most used tags" : "Tags"}>
                  {found.tags.map((tag) => (
                    <CommandItem
                      key={tag.id}
                      value={tag.id}
                      // Keeps the cursor in the field, so the list is still there to click.
                      onMouseDown={(event) => event.preventDefault()}
                      onSelect={() => {
                        done();
                        onTag(tag);
                      }}
                    >
                      <HashIcon aria-hidden="true" className="text-muted-foreground" />
                      <span className="flex-1 truncate">{tag.name}</span>
                      <span className="text-xs text-muted-foreground tabular-nums">{tagged(tag)}</span>
                    </CommandItem>
                  ))}
                </CommandGroup>
              )}
              {found.items.length > 0 && (
                <CommandGroup heading="Titles">
                  {found.items.map((item) => (
                    <CommandItem
                      key={item.id}
                      value={item.id}
                      onMouseDown={(event) => event.preventDefault()}
                      onSelect={() => {
                        done();
                        onPick(item);
                      }}
                    >
                      <ShapeMark item={item} />
                      <span className="truncate">{item.title}</span>
                    </CommandItem>
                  ))}
                </CommandGroup>
              )}
            </CommandList>
          </div>
        )}
      </Command>
    </div>
  );
}
