import { ChevronLeftIcon } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { SampleNote } from "@/lib/sample-notes";

export function OpenNote({ note, onBack }: { note: SampleNote; onBack: () => void }) {
  return (
    <article className="mx-auto flex w-full max-w-2xl flex-col gap-6 px-4 py-6 md:px-10 md:py-12">
      <Button variant="ghost" size="sm" className="self-start md:hidden" onClick={onBack}>
        <ChevronLeftIcon data-icon="inline-start" />
        Back to Notecards
      </Button>
      <header className="flex flex-col gap-3">
        <h1 className="text-2xl font-semibold tracking-tight text-balance">{note.title}</h1>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
          <Badge variant="secondary">
            <span className="capitalize">{note.kind}</span>
          </Badge>
          {note.source ? <span>{note.source}</span> : null}
          <time dateTime={note.date}>{note.dateLabel}</time>
        </div>
      </header>
      <p className="leading-relaxed text-pretty">{note.body}</p>
      <ul aria-label="Tags" className="flex flex-wrap gap-1.5">
        {note.tags.map((tag) => (
          <li key={tag}>
            <Badge variant="outline">{tag}</Badge>
          </li>
        ))}
      </ul>
    </article>
  );
}
