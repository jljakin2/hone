"use client";

import { useLayoutEffect } from "react";

import { rememberEmbeds, signedBy } from "@/lib/editor/embed-cache";
import type { OpenedEmbeds } from "@/lib/vault/embeds";

/**
 * Hands the editor what a note's embeds were as the page opened it, before
 * the editor is made, so its images are drawn with it and nothing moves.
 * Place it before the note's field: its effect runs first.
 */
export function RememberEmbeds({ scope, opened }: { scope: string; opened: OpenedEmbeds }) {
  useLayoutEffect(() => {
    rememberEmbeds(scope, opened.targets, opened.files, signedBy(opened.signedAt));
  }, [scope, opened]);
  return null;
}
