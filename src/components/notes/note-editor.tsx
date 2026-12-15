"use client";

import { useActionState, useId, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import type { SaveState } from "@/lib/notes/actions";
import { isKind, kindLabels, kinds, type Kind } from "@/lib/notes/kinds";
import type { Note } from "@/lib/notes/queries";
import { sourceMax, titleMax } from "@/lib/notes/note-input";

type Action = (state: SaveState, formData: FormData) => Promise<SaveState>;

const kindItems = kinds.map((kind) => ({ value: kind, label: kindLabels[kind] }));

const savedText = { saved: "Saved", filed: "Moved to Notecards" } as const;

/**
 * Title, kind, source and body of one note. The body is a plain textarea: what
 * the writer types is stored as their Markdown, unchanged.
 *
 * `properties` are extra rows (the date, the tags) shown with kind and source,
 * and `footer` sits beside the buttons. Both are outside the form, so their
 * own controls never submit it.
 */
export function NoteEditor({
  note,
  action,
  properties,
  footer,
}: {
  note?: Pick<Note, "title" | "kind" | "source" | "body" | "inInbox">;
  action: Action;
  properties?: React.ReactNode;
  footer?: React.ReactNode;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  // Controlled, because React resets a form's uncontrolled fields after its
  // action runs, and a failed save must not throw away what was typed.
  const [title, setTitle] = useState(note?.title ?? "");
  const [kind, setKind] = useState<Kind | null>(note?.kind ?? null);
  const [source, setSource] = useState(note?.source ?? "");
  const [body, setBody] = useState(note?.body ?? "");
  const formId = useId();
  const inInbox = note?.inInbox ?? false;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1 text-xl font-semibold tracking-tight">
        <label htmlFor={`${formId}-title`} className="sr-only">
          Title
        </label>
        <Input
          id={`${formId}-title`}
          form={formId}
          name="title"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          placeholder="Untitled"
          maxLength={titleMax}
          required
          variant="bare"
        />
      </div>

      <dl className="grid grid-cols-[6rem_minmax(0,1fr)] items-center gap-x-4 gap-y-2 text-sm">
        <dt>
          <span id={`${formId}-kind-label`} className="text-muted-foreground">
            Kind
          </span>
        </dt>
        <dd>
          <Select
            form={formId}
            name="kind"
            items={kindItems}
            value={kind}
            onValueChange={(value) => setKind(isKind(value) ? value : null)}
          >
            <SelectTrigger aria-labelledby={`${formId}-kind-label`} size="sm" className="min-w-32">
              <SelectValue placeholder={inInbox ? "Not filed yet" : "Pick a kind"} />
            </SelectTrigger>
            <SelectContent>
              {kindItems.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </dd>

        <dt>
          <Label htmlFor={`${formId}-source`}>
            <span className="text-sm font-normal text-muted-foreground">Source</span>
          </Label>
        </dt>
        <dd>
          <Input
            id={`${formId}-source`}
            form={formId}
            name="source"
            value={source}
            onChange={(event) => setSource(event.target.value)}
            placeholder="Where it came from"
            maxLength={sourceMax}
            className="h-7"
          />
        </dd>
        {properties}
      </dl>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${formId}-body`}>
          <span className="text-sm font-normal text-muted-foreground">Body</span>
        </Label>
        <div className="font-mono text-sm leading-relaxed">
          <Textarea
            id={`${formId}-body`}
            form={formId}
            name="body"
            value={body}
            onChange={(event) => setBody(event.target.value)}
            placeholder="Write in Markdown"
            spellCheck
            variant="page"
            className="min-h-64"
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {footer}
        <form id={formId} action={formAction} className="flex flex-1 flex-wrap items-center justify-end gap-2">
          <input type="hidden" name="in_inbox" value={String(inInbox)} />
          <p role="status" className="me-auto text-sm text-muted-foreground">
            {state.saved && !pending ? savedText[state.saved] : null}
          </p>
          {state.error && (
            <p role="alert" className="me-auto text-sm text-destructive">
              {state.error}
            </p>
          )}
          {inInbox && (
            <Button type="submit" name="intent" value="file" variant="outline" disabled={pending}>
              Move to Notecards
            </Button>
          )}
          <Button type="submit" disabled={pending}>
            Save
          </Button>
        </form>
      </div>
    </div>
  );
}
