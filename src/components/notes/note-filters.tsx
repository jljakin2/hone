"use client";

import { SearchIcon } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";

import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { isKind, kindLabels, kinds, type Kind } from "@/lib/notes/kinds";
import type { Tag } from "@/lib/notes/queries";

const all = "all";

export type CurrentFilters = { kind?: Kind; tagId?: string; search?: string };

/** Kind, tag and search for a list of notes. Each lives in the URL, so a filtered list can be linked to. */
export function NoteFilters({ tags, current }: { tags: Tag[]; current: CurrentFilters }) {
  const router = useRouter();
  const pathname = usePathname();

  function go(next: CurrentFilters) {
    const params = new URLSearchParams();
    if (next.kind) params.set("kind", next.kind);
    if (next.tagId) params.set("tag", next.tagId);
    if (next.search) params.set("q", next.search);
    const query = params.toString();
    router.push(query ? `${pathname}?${query}` : pathname);
  }

  const kindItems = [
    { value: all, label: "All kinds" },
    ...kinds.map((kind) => ({ value: kind, label: kindLabels[kind] })),
  ];
  const tagItems = [{ value: all, label: "All tags" }, ...tags.map((tag) => ({ value: tag.id, label: tag.name }))];

  return (
    <div className="flex flex-wrap items-center gap-2">
      <form
        role="search"
        className="relative min-w-40 flex-1"
        onSubmit={(event) => {
          event.preventDefault();
          const search = new FormData(event.currentTarget).get("q");
          go({ ...current, search: typeof search === "string" ? search.trim() : undefined });
        }}
      >
        <SearchIcon
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
        />
        <Input
          key={current.search ?? ""}
          type="search"
          name="q"
          aria-label="Search notes"
          placeholder="Search notes"
          defaultValue={current.search}
          className="pl-8"
        />
      </form>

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
