"use client";

import { PlusIcon } from "lucide-react";

import { appKeys } from "@/components/command-menu/app-keys";
import { openCapture } from "@/components/inbox/editable";
import { BarAction } from "@/components/shell/list-controls";

/**
 * The Primitives page's one action, named for what it opens: a primitive
 * starts as a capture and is filed with its kind, as N does anywhere.
 */
export function NewPrimitive() {
  return (
    <BarAction label="New capture" icon={<PlusIcon aria-hidden="true" />} keys={appKeys.newNote.keys[0]} type="button" onClick={() => openCapture()} />
  );
}
