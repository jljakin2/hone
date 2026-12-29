"use client";

import { PlusIcon } from "lucide-react";

import { appKeys } from "@/components/command-menu/app-keys";
import { openCapture } from "@/components/inbox/editable";
import { BarAction } from "@/components/shell/list-controls";
import { Kbd } from "@/components/ui/kbd";
import { EmptyAction, ListEmpty } from "@/components/shell/list-empty";

/**
 * The Primitives page's one action, named for what it opens: a primitive
 * starts as a capture and is filed with its kind, as N does anywhere.
 */
export function NewPrimitive() {
  return (
    <BarAction docked label="New capture" icon={<PlusIcon aria-hidden="true" />} keys={appKeys.newNote.keys[0]} type="button" onClick={() => openCapture()} />
  );
}

/** The Primitives list with nothing in it: what it holds, and the key that starts one. The bar has the button; a phone, with no keys, gets one here. */
export function NoPrimitives() {
  return (
    <ListEmpty
      plant="sprig"
      action={
        <span className="md:hidden">
          <EmptyAction onClick={() => openCapture()}>New primitive</EmptyAction>
        </span>
      }
    >
      The ideas, quotes, questions and stories you keep are listed here.
      <span className="max-md:hidden pointer-coarse:hidden">
        {" "}
        Press <Kbd>{appKeys.newNote.keys[0]}</Kbd> to start one.
      </span>
    </ListEmpty>
  );
}
