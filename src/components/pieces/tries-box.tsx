"use client";

import { XIcon } from "lucide-react";
import { useId } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Textarea } from "@/components/ui/textarea";
import { addTry, chooseTry, type Sentence } from "@/lib/pieces/sentences";
import { useDraft } from "@/lib/use-draft";

const newId = () => crypto.randomUUID();

type TriesProps = {
  sentence: Sentence;
  onAdd: (sentence: Sentence) => void;
  onChoose: (sentence: Sentence) => void;
  onClose: () => void;
};

/**
 * Every try the writer wrote at one sentence, opened directly under it. The
 * writer writes another, and picks the one that goes in the piece. Hone
 * writes nothing here.
 */
export function TriesBox({ sentence, onAdd, onChoose, onClose }: TriesProps) {
  // Another try being typed is kept on this device until it is added.
  const [draft, setDraft] = useDraft(`try:${sentence.id}`);
  const headingId = useId();
  const fieldId = useId();

  function add() {
    const next = addTry(sentence, draft, newId);
    if (next === sentence) return;
    onAdd(next);
    setDraft("");
  }

  return (
    <section
      aria-labelledby={headingId}
      className="my-3 flex flex-col gap-3 rounded-lg border bg-card p-3 font-normal text-card-foreground shadow-xs whitespace-normal"
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          onClose();
        }
      }}
    >
      <div className="flex items-center justify-between gap-2">
        <h3 id={headingId} className="text-sm font-medium text-balance">
          Tries at this sentence
        </h3>
        <div className="flex items-center gap-1">
          <span className="hidden text-xs text-muted-foreground sm:inline">Esc to close</span>
          <Button variant="ghost" size="icon-sm" aria-label="Close the tries" title="Close" onClick={onClose}>
            <XIcon />
          </Button>
        </div>
      </div>

      <RadioGroup
        aria-label="Which try goes in the atomic essay"
        value={sentence.chosen}
        onValueChange={(value) => onChoose(chooseTry(sentence, value as string))}
        className="gap-1"
      >
        {sentence.tries.map((one, i) => (
          <label
            key={one.id}
            className="flex cursor-pointer items-start gap-3 rounded-md px-2 py-1.5 text-sm hover:bg-accent has-data-checked:bg-accent/60"
          >
            <RadioGroupItem value={one.id} aria-label={`Try ${i + 1}: ${one.body}`} className="mt-1" />
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="flex items-center gap-2 text-xs text-muted-foreground">
                Try {i + 1}
                {one.id === sentence.chosen && <Badge variant="secondary">In the atomic essay</Badge>}
              </span>
              <span className="text-reading">{one.body}</span>
            </span>
          </label>
        ))}
      </RadioGroup>

      <div className="flex flex-col gap-2">
        <Label htmlFor={fieldId}>
          <span className="text-xs text-muted-foreground">Write another try</span>
        </Label>
        <div className="text-reading">
          <Textarea
            id={fieldId}
            autoFocus
            rows={1}
            value={draft}
            variant="page"
            className="min-h-0"
            onChange={(event) => setDraft(event.target.value.replace(/[\r\n]+/g, " "))}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                add();
              }
            }}
          />
        </div>
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs text-muted-foreground text-pretty">Enter adds it. Above, pick the one for the atomic essay.</p>
          <div className="flex gap-1">
            <Button size="sm" variant="outline" disabled={!draft.trim()} onClick={add}>
              Add try
            </Button>
            <Button size="sm" onClick={onClose}>
              Done
            </Button>
          </div>
        </div>
      </div>
    </section>
  );
}
