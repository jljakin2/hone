"use client";

import { SearchIcon } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef } from "react";

import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { isKind, kindLabels, primitiveKinds, type Kind } from "@/lib/notes/kinds";
import { looseEndsParam } from "@/lib/notes/note-input";
import type { Tag } from "@/lib/notes/queries";

const all = "all";

export type CurrentFilters = { kind?: Kind; tagId?: string; search?: string; looseEnds?: boolean };

// The search field on screen. Next keeps pages the writer has left in the
// document, hidden; React runs their effects' cleanup while they are hidden,
// so only the filters on screen hold this.
let focusField: (() => void) | null = null;

/** Puts the cursor in the search field on screen. False when there is none. */
export function focusNoteSearch() {
  focusField?.();
  return focusField !== null;
}

/** Which notes, kind, tag and search for a list of notes. Each lives in the URL, so a filtered list can be linked to. */
export function NoteFilters({
  tags,
  current,
  focusSearch = false,
}: {
  tags: Tag[];
  current: CurrentFilters;
  /** Arrived by Search: start with the cursor in the search field. */
  focusSearch?: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const field = useRef<HTMLInputElement>(null);

  // Runs again when a kept page comes back on screen, which autoFocus would not.
  useEffect(() => {
    const focus = () => field.current?.focus();
    focusField = focus;
    if (focusSearch) focus();
    return () => {
      if (focusField === focus) focusField = null;
    };
  }, [focusSearch]);

  function go(next: CurrentFilters) {
    const params = new URLSearchParams();
    if (next.looseEnds) params.set("show", looseEndsParam);
    if (next.kind) params.set("kind", next.kind);
    if (next.tagId) params.set("tag", next.tagId);
    if (next.search) params.set("q", next.search);
    const query = params.toString();
    router.push(query ? `${pathname}?${query}` : pathname);
  }

  const kindItems = [
    { value: all, label: "All kinds" },
    ...primitiveKinds.map((kind) => ({ value: kind, label: kindLabels[kind] })),
  ];
  const showItems = [
    { value: all, label: "All primitives" },
    { value: looseEndsParam, label: "Loose ends" },
  ];
  const tagItems = [{ value: all, label: "All tags" }, ...tags.map((tag) => ({ value: tag.id, label: tag.name }))];

  return (
    <div className="flex flex-wrap items-center gap-2">
      <form
        role="search"
        className="min-w-40 flex-1"
        onSubmit={(event) => {
          event.preventDefault();
          const search = new FormData(event.currentTarget).get("q");
          go({ ...current, search: typeof search === "string" ? search.trim() : undefined });
        }}
      >
        <InputGroup>
          <InputGroupAddon>
            <SearchIcon aria-hidden="true" />
          </InputGroupAddon>
          <InputGroupInput
            key={current.search ?? ""}
            ref={field}
            type="search"
            name="q"
            aria-label="Search primitives"
            placeholder="Search primitives"
            defaultValue={current.search}
          />
        </InputGroup>
      </form>

      <Select
        items={showItems}
        value={current.looseEnds ? looseEndsParam : all}
        onValueChange={(value) => go({ ...current, looseEnds: value === looseEndsParam })}
      >
        <SelectTrigger aria-label="Show" size="sm">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {showItems.map((item) => (
            <SelectItem key={item.value} value={item.value}>
              {item.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <Select
        items={kindItems}
        value={current.kind ?? all}
        onValueChange={(value) => go({ ...current, kind: isKind(value) ? value : undefined })}
      >
        <SelectTrigger aria-label="Filter by kind" size="sm">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {kindItems.map((item) => (
            <SelectItem key={item.value} value={item.value}>
              {item.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <Select
        items={tagItems}
        value={current.tagId ?? all}
        onValueChange={(value) => go({ ...current, tagId: value === all || !value ? undefined : value })}
      >
        <SelectTrigger aria-label="Filter by tag" size="sm">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {tagItems.map((item) => (
            <SelectItem key={item.value} value={item.value}>
              {item.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
