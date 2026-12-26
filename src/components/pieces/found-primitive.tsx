import { Mark, markOf } from "@/components/shell/mark";
import type { FoundNote } from "@/lib/pieces/queries";

/**
 * A primitive in a list to pick from, as the shell's row composes one: its
 * mark, its title, how it starts as quiet words after it, and where it is
 * from at the far end. A title alone seldom says which note it is.
 */
export function FoundPrimitive({ note }: { note: FoundNote }) {
  return (
    <>
      <Mark of={markOf({ kind: note.kind })} />
      <span className="flex min-w-0 flex-1 max-md:flex-col md:items-baseline md:gap-step-2">
        <span className="min-w-0 shrink-0 truncate max-md:max-w-full md:max-w-3/5">{note.title}</span>
        {/* On a phone the second line: how it starts, cut to leave its source whole. */}
        <span className="flex min-w-0 items-baseline gap-step-2 text-caption text-muted-foreground md:flex-1">
          {note.line && <span className="min-w-0 flex-1 truncate">{note.line}</span>}
          {note.source && <span className="max-w-2/5 shrink-0 truncate md:ms-auto md:max-w-48">{note.source}</span>}
        </span>
      </span>
    </>
  );
}

/** Moves through a finder's rows with the arrow keys: down from the field into the list, and up out of it again. */
export function moveThroughRows(event: React.KeyboardEvent<HTMLElement>) {
  if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
  const finder = event.currentTarget;
  const rows = [...finder.querySelectorAll<HTMLElement>("[data-finder-row]")];
  const at = rows.indexOf(document.activeElement as HTMLElement);
  const to = event.key === "ArrowDown" ? rows[at + 1] : at <= 0 ? finder.querySelector<HTMLElement>("input") : rows[at - 1];
  if (!to) return;
  event.preventDefault();
  to.focus();
}
