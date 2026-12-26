"use client";

import { useId } from "react";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Textarea } from "@/components/ui/textarea";
import { addTry, chooseTry, type Sentence } from "@/lib/pieces/sentences";
import { useDraft } from "@/lib/use-draft";
import { cn } from "@/lib/utils";

const newId = () => crypto.randomUUID();

type TriesProps = {
  sentence: Sentence;
  onAdd: (sentence: Sentence) => void;
  onChoose: (sentence: Sentence) => void;
  onClose: () => void;
};

/**
 * Every try the writer wrote at one sentence, as plain lines directly under
 * it, in the page's own type: the one that goes in the piece reads at full
 * strength, the rest quieter. A press, or its number typed into the empty
 * line, picks one; the last line is where another is written. Escape, Done
 * or a press on the page's words closes them. Hone writes nothing here.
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

  const choose = (id: string) => onChoose(chooseTry(sentence, id));

  return (
    <section
      data-tries=""
      aria-labelledby={headingId}
      className="my-step-2 flex flex-col font-normal whitespace-normal motion-safe:animate-in motion-safe:duration-150 motion-safe:fade-in-0"
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          onClose();
        }
      }}
    >
      <h3 id={headingId} className="sr-only">
        Tries at this sentence
      </h3>

      <RadioGroup
        aria-label="Which try goes in the atomic essay"
        value={sentence.chosen}
        onValueChange={(value) => choose(value as string)}
        className="gap-0"
      >
        {sentence.tries.map((one, i) => (
          <label
            key={one.id}
            className="group/try relative flex min-h-touch cursor-pointer items-start gap-step-2 rounded-sm py-step-1 text-muted-foreground hover:text-foreground has-data-checked:text-foreground has-focus-visible:ring-2 has-focus-visible:ring-ring/60 md:min-h-0"
          >
            <RadioGroupItem unseen value={one.id} aria-label={`Try ${i + 1}: ${one.body}`} />
            {/* The one that goes in the piece: its number stands at full strength, with a rule beside the line. */}
            <span
              aria-hidden="true"
              className="absolute inset-y-step-1 -start-step-3 hidden w-0.5 rounded-full bg-foreground group-has-data-checked/try:block"
            />
            <span className={cn(numberClass, "group-has-data-checked/try:font-medium group-has-data-checked/try:text-foreground")}>{i + 1}</span>
            <span className="min-w-0 flex-1 text-reading">{one.body}</span>
          </label>
        ))}
      </RadioGroup>

      {/* A thumb anywhere on the line lands in the field. */}
      <div
        className="flex items-start gap-step-2 text-reading md:py-step-1"
        onClick={(event) => event.currentTarget.querySelector("textarea")?.focus()}
      >
        <Label htmlFor={fieldId} className="sr-only">
          Write another try
        </Label>
        <span aria-hidden="true" className={cn(numberClass, "max-md:mt-step-2")}>
          +
        </span>
        <Textarea
          id={fieldId}
          autoFocus
          rows={1}
          value={draft}
          variant="try"
          placeholder="Write another try"
          onChange={(event) => setDraft(event.target.value.replace(/[\r\n]+/g, " "))}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              add();
              return;
            }
            // In the empty line a try's number picks it, and the arrows move the choice.
            if (draft || event.metaKey || event.ctrlKey || event.altKey) return;
            const at = sentence.tries.findIndex((one) => one.id === sentence.chosen);
            const to = /^[1-9]$/.test(event.key)
              ? sentence.tries[Number(event.key) - 1]
              : event.key === "ArrowUp"
                ? sentence.tries[at - 1]
                : event.key === "ArrowDown"
                  ? sentence.tries[at + 1]
                  : undefined;
            if (!to) return;
            event.preventDefault();
            choose(to.id);
          }}
        />
        <span className="flex h-[calc(var(--reading-size)*var(--reading-leading))] shrink-0 items-center max-md:mt-step-2">
          <Button size="tap" variant="quiet" onClick={onClose}>
            Done
          </Button>
        </span>
      </div>
    </section>
  );
}

// A try's number, on the first line of its words.
const numberClass =
  "flex h-[calc(var(--reading-size)*var(--reading-leading))] w-step-4 shrink-0 items-center text-caption text-muted-foreground tabular-nums";
