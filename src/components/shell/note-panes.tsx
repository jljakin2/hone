import { sampleNotes, type SampleNote } from "@/lib/sample-notes";
import { cn } from "@/lib/utils";

import { NoteList } from "./note-list";
import { OpenNote } from "./open-note";

/**
 * The list and the open note. Side by side from `md` up; on a phone, one at a
 * time, chosen by `view`.
 */
export function NotePanes({
  note,
  view,
  onOpen,
  onBack,
}: {
  note: SampleNote;
  view: "list" | "note";
  onOpen: (id: string) => void;
  onBack: () => void;
}) {
  return (
    <div className="flex min-h-0 flex-1">
      <div
        className={cn(
          "w-full min-w-0 flex-col overflow-y-auto md:flex md:w-72 md:shrink-0 md:border-e lg:w-80",
          view === "list" ? "flex" : "hidden",
        )}
      >
        <div className="hidden h-12 shrink-0 items-center gap-2 border-b px-4 text-sm font-medium md:flex">
          Notecards
          <span className="text-muted-foreground tabular-nums">{sampleNotes.length}</span>
        </div>
        <NoteList notes={sampleNotes} openId={note.id} onOpen={onOpen} />
      </div>
      <div
        className={cn(
          "min-w-0 flex-1 overflow-y-auto md:block",
          view === "note" ? "block" : "hidden",
        )}
      >
        <OpenNote note={note} onBack={onBack} />
      </div>
    </div>
  );
}
