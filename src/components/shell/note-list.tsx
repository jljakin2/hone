import type { SampleNote } from "@/lib/sample-notes";
import { cn } from "@/lib/utils";

export function NoteList({
  notes,
  openId,
  onOpen,
}: {
  notes: SampleNote[];
  openId: string;
  onOpen: (id: string) => void;
}) {
  return (
    <ul aria-label="Notecards" className="flex flex-col gap-px p-2">
      {notes.map((note) => {
        const titleId = `note-title-${note.id}`;
        const isOpen = note.id === openId;
        return (
          <li key={note.id}>
            <button
              type="button"
              aria-labelledby={titleId}
              aria-current={isOpen ? "true" : undefined}
              onClick={() => onOpen(note.id)}
              className={cn(
                "flex w-full flex-col gap-1 rounded-md px-3 py-2.5 text-start outline-none focus-visible:ring-3 focus-visible:ring-ring/50 hover:bg-accent",
                isOpen && "bg-accent",
              )}
            >
              <span id={titleId} className="truncate text-sm font-medium">
                {note.title}
              </span>
              <span className="flex gap-2 text-xs text-muted-foreground">
                <span className="capitalize">{note.kind}</span>
                <span aria-hidden="true">·</span>
                <time dateTime={note.date}>{note.dateLabel}</time>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
