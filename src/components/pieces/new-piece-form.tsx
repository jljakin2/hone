"use client";

import { useActionState, useId, useState } from "react";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { startPiece } from "@/lib/pieces/actions";
import { claimMax } from "@/lib/pieces/piece-input";

import { claimFieldClass, claimPlaceholder, oneLine } from "./claim-field";

/** A first guess at the claim, which may be left empty, then Start. */
export function NewPieceForm() {
  const [state, action, pending] = useActionState(startPiece, {});
  // Controlled, so a failed start keeps what was typed.
  const [claim, setClaim] = useState("");
  const id = useId();
  const errorId = useId();

  return (
    <form action={action} className="flex flex-col gap-4">
      <div className="flex flex-col gap-0.5">
        <Label htmlFor={id}>
          <span className="text-xs text-muted-foreground">Claim</span>
        </Label>
        <Textarea
          id={id}
          name="claim"
          rows={1}
          autoFocus
          maxLength={claimMax}
          placeholder={claimPlaceholder}
          aria-describedby={state.error ? errorId : undefined}
          value={claim}
          onChange={(event) => setClaim(oneLine(event.target.value))}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              // Once, however many times Enter is pressed while it starts.
              if (!pending) event.currentTarget.form?.requestSubmit();
            }
          }}
          className={claimFieldClass}
        />
        <p className="text-sm text-muted-foreground text-pretty">You can change it at any time, or leave it for now.</p>
      </div>
      {state.error && (
        <p id={errorId} role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      )}
      <Button type="submit" disabled={pending} className="self-start">
        Start
      </Button>
    </form>
  );
}
