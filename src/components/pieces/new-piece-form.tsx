"use client";

import { useEffect, useId, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { startPiece, type StartState } from "@/lib/pieces/actions";
import { claimMax } from "@/lib/pieces/piece-input";

import { persist } from "./attempt";
import { claimFieldClass, claimPlaceholder, oneLine } from "./claim-field";
import { StepBar } from "./step-bar";

/**
 * A first guess at the claim, which may be left empty, then Start. The page
 * makes the piece's id, so a start that does not reach the server is sent
 * again on its own as the same piece, with the claim and the steps on screen.
 */
export function NewPieceForm() {
  const [retrying, setRetrying] = useState(false);
  // Plain state, not a transition: a start being sent again must never hold a sidebar click.
  const [pending, setPending] = useState(false);
  const [state, setState] = useState<StartState>({});
  // Controlled, so a failed start keeps what was typed.
  const [claim, setClaim] = useState("");
  const id = useId();
  const errorId = useId();
  // A writer who leaves while Start is being sent again has moved on: it stops, so it never takes them back.
  const left = useRef(false);
  useEffect(() => {
    left.current = false;
    return () => {
      left.current = true;
    };
  }, []);

  async function start(form: FormData) {
    form.set("id", crypto.randomUUID());
    setPending(true);
    setState({});
    try {
      setState(await persist(() => (left.current ? Promise.resolve({}) : startPiece({}, form)), setRetrying));
    } catch {
      // `persist` throws only the server's redirect to the new piece, which the router follows.
      return;
    }
    setPending(false);
  }

  return (
    <form
      // Once, however many times Start is pressed while it starts. The button is never disabled.
      onSubmit={(event) => {
        event.preventDefault();
        if (!pending) void start(new FormData(event.currentTarget));
      }}
      className="flex flex-col gap-4"
    >
      {/* The piece's frame shows at once, while the server makes the piece. */}
      {pending && <StepBar current="Ideas" />}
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
              event.currentTarget.form?.requestSubmit();
            }
          }}
          className={claimFieldClass}
        />
        <p className="text-sm text-muted-foreground text-pretty">You can change it at any time, or leave it for now.</p>
      </div>
      <p role="status" className="text-sm text-muted-foreground text-pretty empty:hidden">
        {retrying ? "Not saved yet. Retrying." : ""}
      </p>
      {state.error && (
        <p id={errorId} role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      )}
      <Button type="submit" className="self-start">
        Start
      </Button>
    </form>
  );
}
