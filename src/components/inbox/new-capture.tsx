"use client";

import { openCapture } from "@/components/inbox/editable";
import { BarAction } from "@/components/shell/list-controls";

/** The inbox's one action, drawn before the inbox itself is there: it opens the capture as soon as it can be. */
export function NewCapture({ icon }: { icon: React.ReactNode }) {
  return <BarAction docked label="New capture" icon={icon} keys="N" type="button" onClick={() => openCapture()} />;
}
