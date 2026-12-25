"use client";

import { EllipsisIcon, MergeIcon, PencilIcon, Trash2Icon } from "lucide-react";
import { useRef } from "react";

import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Kbd } from "@/components/ui/kbd";

/**
 * What can be done to one tag: rename it, merge it into another, delete it.
 * The keys beside each also work while the menu is open. Whatever is chosen
 * starts once the menu has closed and handed the cursor back, so a field or a
 * dialog it opens keeps the cursor.
 */
export function TagMenu({
  name,
  variant = "ghost",
  onRename,
  onMerge,
  onDelete,
}: {
  name: string;
  variant?: "ghost" | "outline";
  onRename: () => void;
  onMerge: () => void;
  onDelete: () => void;
}) {
  // What was chosen, held until the menu has closed. On a computer that is
  // when its popup has gone; a phone's sheet reports only that it has closed,
  // so a short wait stands in for the second report.
  const chosen = useRef<(() => void) | null>(null);
  const wait = useRef<ReturnType<typeof setTimeout>>(undefined);
  const settle = () => {
    clearTimeout(wait.current);
    const action = chosen.current;
    chosen.current = null;
    action?.();
  };

  return (
    <DropdownMenu
      onOpenChange={(open) => {
        clearTimeout(wait.current);
        if (open) chosen.current = null;
        else wait.current = setTimeout(settle, 250);
      }}
      onOpenChangeComplete={(open) => {
        if (!open) settle();
      }}
    >
      <DropdownMenuTrigger render={<Button variant={variant} size="icon-sm" aria-label={`Actions for ${name}`} className="max-md:size-11" />}>
        <EllipsisIcon aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="min-w-44"
        onKeyDown={(event) => {
          if (event.metaKey || event.ctrlKey || event.altKey) return;
          const key = { e: "rename", m: "merge", Backspace: "delete", Delete: "delete" }[event.key];
          if (!key) return;
          event.preventDefault();
          // Not the menu's own typeahead, which would only move to the item: the key chooses it.
          event.preventBaseUIHandler();
          event.currentTarget.querySelector<HTMLElement>(`[data-does="${key}"]`)?.click();
        }}
      >
        <DropdownMenuItem data-does="rename" onClick={() => (chosen.current = onRename)}>
          <PencilIcon aria-hidden="true" strokeWidth={1.5} />
          Rename
          <Kbd className="ms-auto max-md:hidden">E</Kbd>
        </DropdownMenuItem>
        <DropdownMenuItem data-does="merge" onClick={() => (chosen.current = onMerge)}>
          <MergeIcon aria-hidden="true" strokeWidth={1.5} />
          Merge into…
          <Kbd className="ms-auto max-md:hidden">M</Kbd>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem data-does="delete" variant="destructive" onClick={() => (chosen.current = onDelete)}>
          <Trash2Icon aria-hidden="true" strokeWidth={1.5} />
          Delete
          <Kbd className="ms-auto max-md:hidden">⌫</Kbd>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
