"use client";

import { useId, useState } from "react";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Textarea } from "@/components/ui/textarea";
import { addTry, chooseTry, type Sentence } from "@/lib/pieces/sentences";

const newId = () => crypto.randomUUID();

type TriesProps = {
  sentence: Sentence;
  onAdd: (sentence: Sentence) => void;
  onChoose: (sentence: Sentence) => void;
  onClose: () => void;
};

/**
 * Every try the writer wrote at one sentence, opened directly under it, in
 * the page's own type. The writer writes another, and picks the one that goes
 * in the piece. Done, Escape or a press on the page's words closes it. Hone
 * writes nothing here.
 */
export function TriesBox({ sentence, onAdd, onChoose, onClose }: TriesProps) {
  const [draft, setDraft] = useState("");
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
      data-tries=""
      aria-labelledby={headingId}
      className="my-step-3 flex flex-col gap-step-2 rounded-lg bg-muted/60 p-step-3 font-normal whitespace-normal motion-safe:animate-in motion-safe:duration-150 motion-safe:fade-in-0"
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
        onValueChange={(value) =>
          onChoose(chooseTry(sentence, value as string))
        }
        className="gap-0"
      >
        {sentence.tries.map((one, i) => (
          <label
            key={one.id}
            className="-mx-step-2 flex min-h-touch cursor-pointer items-start gap-step-3 rounded-md px-step-2 py-step-2 text-muted-foreground hover:bg-accent has-data-checked:text-foreground md:min-h-0"
          >
            <span className="flex h-[calc(var(--reading-size)*var(--reading-leading))] items-center">
              <RadioGroupItem
                value={one.id}
                aria-label={`Try ${i + 1}: ${one.body}`}
              />
            </span>
            <span className="min-w-0 flex-1 text-reading">{one.body}</span>
            <span className="flex h-[calc(var(--reading-size)*var(--reading-leading))] shrink-0 items-center text-caption text-muted-foreground tabular-nums">
              {i + 1}
            </span>
          </label>
        ))}
      </RadioGroup>

      <div className="flex flex-col gap-step-2 border-t pt-step-2">
        <Label htmlFor={fieldId} className="sr-only">
          Write another try
        </Label>
        {/* A thumb anywhere on the line lands in the field. */}
        <div className="flex min-h-touch items-center text-reading md:min-h-0" onClick={(event) => event.currentTarget.querySelector("textarea")?.focus()}>
          <Textarea
            id={fieldId}
            autoFocus
            rows={1}
            value={draft}
            variant="page"
            placeholder="Write another try"
            onChange={(event) =>
              setDraft(event.target.value.replace(/[\r\n]+/g, " "))
            }
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                add();
              }
            }}
          />
        </div>
        <div className="flex items-center justify-between gap-step-2">
          <p className="text-caption text-muted-foreground text-pretty">
            Enter adds it. Pick the one that stays.{" "}
            <span className="max-md:hidden">Esc closes.</span>
          </p>
          <div className="flex shrink-0 gap-step-1">
            <Button
              size="tap"
              variant="ghost"
              disabled={!draft.trim()}
              onClick={add}
            >
              Add try
            </Button>
            <Button size="tap" variant="outline" onClick={onClose}>
              Done
            </Button>
          </div>
        </div>
      </div>
    </section>
  );
}
