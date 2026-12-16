import Link from "next/link";

import type { PieceSummary } from "@/lib/pieces/queries";

const dateFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** The writer's pieces: each claim, or a note that it has none yet, over a muted line of counts. */
export function PieceList({ pieces }: { pieces: PieceSummary[] }) {
  if (!pieces.length) {
    return <p className="px-3 py-8 text-sm text-muted-foreground text-pretty">No pieces yet. Start one with a first guess at what it says.</p>;
  }

  return (
    <ul aria-label="Pieces" className="flex flex-col gap-px">
      {pieces.map((piece) => (
        <li key={piece.id}>
          <Link
            href={`/pieces/${piece.id}`}
            className="flex flex-col gap-1 rounded-md px-3 py-2.5 outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            {piece.claim ? (
              <span className="line-clamp-2 text-sm font-medium">{piece.claim}</span>
            ) : (
              <span className="text-sm text-muted-foreground italic">No claim yet</span>
            )}
            <span className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
              <span>{count(piece.ideaCount, "idea", "ideas")}</span>
              <span aria-hidden="true">·</span>
              <span>{count(piece.noteCount, "note gathered", "notes gathered")}</span>
              <span aria-hidden="true">·</span>
              <time dateTime={piece.updatedAt}>{dateFormat.format(new Date(piece.updatedAt))}</time>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
