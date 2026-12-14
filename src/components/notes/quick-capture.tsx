"use client";

import { useActionState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { captureNote } from "@/lib/notes/actions";

/** One line into the inbox, for a thought caught in a hurry. */
export function QuickCapture() {
  const [state, action, pending] = useActionState(captureNote, {});

  return (
    <form action={action} className="flex flex-col gap-1.5">
      <div className="flex gap-2">
        <label htmlFor="capture" className="sr-only">
          Jot a note
        </label>
        <Input
          id="capture"
          name="title"
          placeholder="Jot a note"
          autoComplete="off"
          maxLength={300}
          aria-invalid={state.error ? true : undefined}
          aria-describedby={state.error ? "capture-error" : undefined}
          required
        />
        <Button type="submit" variant="outline" disabled={pending}>
          Add to inbox
        </Button>
      </div>
      {state.error && (
        <p id="capture-error" role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      )}
    </form>
  );
}
