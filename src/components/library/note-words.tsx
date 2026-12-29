"use client";

import { useEffect, useState } from "react";

import { iconName, KindIcon } from "@/components/shell/icons";
import { ReadView } from "@/components/editor/formatted";
import type { NoteRow } from "@/components/library/note-rows";
import { Button } from "@/components/ui/button";

// The words of the notes gone past, to show at once on the way back.
const readWords = new Map<string, string>();

/** Reads a note's words, and keeps them for the next time it is shown. */
export async function fetchWords(id: string, signal: AbortSignal): Promise<string | null> {
  const response = await fetch(`/note-words?note=${id}`, { signal }).catch(() => null);
  const found = response?.ok ? ((await response.json().catch(() => null)) as { words: string } | null) : null;
  if (found) readWords.set(id, found.words);
  return found?.words ?? null;
}

/** The note as its own page shows it, to read: its title, what it is, and its words. */
export function NoteWords({ row }: { row: Pick<NoteRow, "id" | "title" | "kind" | "meta" | "tags"> }) {
  const [words, setWords] = useState<string | null | undefined>(() => readWords.get(row.id));
  const [tries, setTries] = useState(0);

  useEffect(() => {
    const leaving = new AbortController();
    void fetchWords(row.id, leaving.signal).then((found) => {
      if (!leaving.signal.aborted) setWords((now) => found ?? now ?? null);
    });
    return () => leaving.abort();
  }, [row.id, tries]);

  return (
    <article className="mx-auto flex w-full max-w-165 flex-col gap-step-4 px-step-5 py-step-5 min-[100rem]:py-step-7 min-[100rem]:[--reading-size:1.125rem]">
      <header className="flex flex-col gap-step-2">
        <h2 className="text-title text-balance wrap-anywhere">{row.title || "Untitled"}</h2>
        <p className="flex flex-wrap items-center gap-x-step-3 gap-y-step-1 text-ui text-muted-foreground">
          <span className="flex items-center gap-step-2">
            <KindIcon name={iconName(row.kind)} className="size-3.5" />
            {row.kind}
          </span>
          {row.meta && <span className="wrap-anywhere">{row.meta}</span>}
          {row.tags?.map((tag) => <span key={tag.id}>#{tag.name}</span>)}
        </p>
      </header>
      {words ? (
        <div className="text-reading">
          <ReadView text={words} />
        </div>
      ) : words === "" ? (
        <p className="text-ui text-muted-foreground">No words yet.</p>
      ) : words === null ? (
        <div className="flex flex-wrap items-center gap-step-2">
          <p role="alert" className="text-ui text-pretty text-muted-foreground">
            The words didn&apos;t load.
          </p>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setWords(undefined);
              setTries((count) => count + 1);
            }}
          >
            Try again
          </Button>
        </div>
      ) : (
        <div aria-busy="true" className="min-h-40" />
      )}
    </article>
  );
}
