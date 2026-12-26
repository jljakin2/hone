"use client";

import { PlusIcon } from "lucide-react";

import { appKeys } from "@/components/command-menu/app-keys";
import { openCapture } from "@/components/inbox/editable";
import { BarAction } from "@/components/shell/list-controls";
import { EmptyAction, ListEmpty } from "@/components/shell/list-empty";

/**
 * The Primitives page's one action. A primitive starts as a capture and is
 * filed with its kind, so this opens the capture, as N does anywhere.
 */
export function NewPrimitive() {
  return (
    <BarAction label="New primitive" icon={<PlusIcon aria-hidden="true" />} keys={appKeys.newNote.keys[0]} type="button" onClick={() => openCapture()} />
  );
}

/** The Primitives list with nothing in it: what it holds, and the same way to start one. */
export function NoPrimitives() {
  return (
    <ListEmpty
      action={
        <EmptyAction keys={appKeys.newNote.keys[0]} onClick={() => openCapture()}>
          New primitive
        </EmptyAction>
      }
    >
      The ideas, quotes, questions and stories you keep are listed here.
    </ListEmpty>
  );
}
