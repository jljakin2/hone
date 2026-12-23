"use client";

import { useEffect, useRef, useState } from "react";

import { isEditable } from "@/components/inbox/editable";
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Kbd } from "@/components/ui/kbd";
import { byWeight, type PlacedItem } from "@/lib/graph/graph";
import { cn } from "@/lib/utils";

import { panelClass } from "./map-panels";
import { ShapeMark } from "./shape";

const most = 8;

/** Titles that hold every word typed, those starting with it first, then items under a tag that does. */
function find(items: PlacedItem[], text: string, tagName: (id: string) => string): PlacedItem[] {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const score = (item: PlacedItem) => {
    const title = item.title.toLowerCase();
    if (words.every((word) => title.includes(word))) return title.startsWith(words[0]) ? 0 : 1;
    return item.tagIds.some((id) => words.every((word) => tagName(id).toLowerCase().includes(word))) ? 2 : 3;
  };
  return items
    .map((item) => ({ item, score: score(item) }))
    .filter((one) => one.score < 3)
    .sort((a, b) => a.score - b.score || byWeight(a.item, b.item))
    .slice(0, most)
    .map(({ item }) => item);
}

/** Finds an item by its title or a tag and takes the map to it. F puts the cursor here. */
export function MapSearch({
  items,
  tagName,
  onPick,
}: {
  items: PlacedItem[];
  tagName: (id: string) => string;
  onPick: (item: PlacedItem) => void;
}) {
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const found = open ? find(items, text, tagName) : [];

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

  const searching = open && text.trim() !== "";
  return (
    // Its own height is held, so the list opens over the map and moves nothing.
    <div className="relative h-11.5 w-full sm:w-72">
      <div data-map-panel className={cn(panelClass, "absolute inset-x-0 top-0 z-10 overflow-hidden")}>
        <Command
          shouldFilter={false}
          vimBindings={false}
          label="Find on the map"
          onKeyDown={(event) => {
            if (event.key !== "Escape") return;
            // The first Escape is the field's own; the map's comes after.
            event.stopPropagation();
            setOpen(false);
            input.current?.blur();
          }}
          onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
          }}
        >
          <CommandInput
            ref={input}
            value={text}
            onValueChange={(value) => {
              setText(value);
              setOpen(true);
            }}
            onFocus={() => setOpen(true)}
            placeholder="Find a title or tag"
          />
          {!text && <Kbd className="absolute end-3.5 top-3 max-md:hidden">F</Kbd>}
          {searching && (
            <CommandList>
              <CommandEmpty>No title or tag matches</CommandEmpty>
              {found.map((item) => (
                <CommandItem
                  key={item.id}
                  value={item.id}
                  // Keeps the cursor in the field, so the list is still there to click.
                  onMouseDown={(event) => event.preventDefault()}
                  onSelect={() => {
                    setOpen(false);
                    onPick(item);
                  }}
                >
                  <ShapeMark shape={item.shape} filled={item.essays.length > 0} />
                  <span className="truncate">{item.title}</span>
                </CommandItem>
              ))}
            </CommandList>
          )}
        </Command>
      </div>
    </div>
  );
}
