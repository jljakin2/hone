"use client";

import { useRouter } from "next/navigation";
import { createContext, use, useState } from "react";

import { useDeleteUndo } from "@/components/library/delete-undo";
import type { Deletes } from "@/components/library/note-rows";

const DeletesContext = createContext<Deletes | null>(null);

export function useSharedDeletes(): Deletes {
  const deletes = use(DeletesContext);
  if (!deletes) throw new Error("A list that shares its deletes sits in SharedDeletes.");
  return deletes;
}

/** Round a page of several lists: a note may be in more than one of them, so a delete takes it from them all, and one undo puts it back. */
export function SharedDeletes({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set());
  const remove = useDeleteUndo({
    hide: (ids) => setHidden((now) => new Set([...now, ...ids])),
    show: (ids) => setHidden((now) => new Set([...now].filter((id) => !ids.includes(id)))),
    settled: () => router.refresh(),
  });
  return <DeletesContext value={{ hidden, remove }}>{children}</DeletesContext>;
}
