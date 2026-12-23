"use client";

import { createContext, useContext } from "react";

import type { LinkPreview, ShownImage } from "@/lib/notes/capture-actions";
import type { Kind } from "@/lib/notes/kinds";

/** Pending while it uploads, shown meanwhile from the writer's own file. */
export type CardImage = ShownImage & { pending?: boolean };

export type Card = {
  id: string;
  title: string;
  body: string;
  /** Empty for the empty space until the writer starts. */
  createdAt: string;
  images: CardImage[];
  previews: LinkPreview[];
  /** The working folder it sat in, for a capture from a vault's inbox. */
  group?: string;
  /** Its path in the vault, which its images are found from. */
  sourcePath?: string | null;
};

/** What a card asks of the pile it sits in. */
export type PileActions = {
  /** The card being written in, or "composer" for the empty space. */
  setActive: (id: string | null) => void;
  /** The empty space's id, made the first time it is needed. */
  claim: () => string;
  /** A card's element, so an image dropped on it joins it. */
  register: (element: HTMLElement, addFiles: (files: File[]) => void) => () => void;
  addFiles: (id: string, files: File[], ensureSaved: () => Promise<unknown>) => void;
  setPreviews: (id: string, previews: LinkPreview[]) => void;
  setImageUrl: (id: string, imageId: string, url: string) => void;
  removeImage: (id: string, image: CardImage) => void;
  undoRemoveImage: (imageId: string) => void;
  /** The empty space is done with: it joins the pile, or leaves nothing behind. */
  settle: (id: string, body: string, createdAt: string, saved: boolean) => void;
  /** A card's words as they stand, so the pile can tell when a card is left with nothing in it. */
  track: (id: string, words: () => string) => () => void;
  /** A card's words were emptied out: it goes, with an undo. */
  emptied: (id: string, words: string) => void;
  /** Filed at once on the screen; the server catches up, and the card comes back if it cannot. */
  file: (id: string, kind: Kind, title: string, flush: () => Promise<unknown>) => void;
};

export const PileContext = createContext<PileActions | null>(null);

export function usePile(): PileActions {
  const actions = useContext(PileContext);
  if (!actions) throw new Error("A capture card sits in a pile.");
  return actions;
}
