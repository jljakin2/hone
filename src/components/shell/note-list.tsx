import { Button } from "@/components/ui/button";
import type { SampleNote } from "@/lib/sample-notes";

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
            <Button
              variant={isOpen ? "secondary" : "ghost"}
              aria-labelledby={titleId}
              aria-current={isOpen ? "true" : undefined}
              onClick={() => onOpen(note.id)}
              className="h-auto w-full"
            >
              <span className="flex min-w-0 flex-1 flex-col items-start gap-1 px-0.5 py-2 text-start font-normal">
                <span id={titleId} className="w-full truncate text-sm font-medium">
                  {note.title}
                </span>
                <span className="flex gap-2 text-xs text-muted-foreground">
                  <span className="capitalize">{note.kind}</span>
                  <span aria-hidden="true">·</span>
                  <time dateTime={note.date}>{note.dateLabel}</time>
                </span>
              </span>
            </Button>
          </li>
        );
      })}
    </ul>
  );
}
