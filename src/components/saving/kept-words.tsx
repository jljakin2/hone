"use client";

import { useEffect } from "react";

import { sendKeptPieces } from "@/components/pieces/piece-store";
import { onScope, openedScope } from "@/lib/kept-store";

import { LoadWatch } from "./load-watch";
import { SaveStatus } from "./save-status";

/**
 * On every signed-in page: says in one place whether the writer's words are
 * saved, says so when a page is still loading after eight seconds, and sends the words of atomic essays this browser kept but never
 * sent, as when a tab was closed or the connection lost, from whichever page
 * the writer opens next. A primitive's kept words are sent by SendKeptNotes.
 */
export function KeptWords() {
  useEffect(() => {
    // Once the app around the page says who is signed in, and again if that changes.
    if (openedScope()) sendKeptPieces();
    return onScope(sendKeptPieces);
  }, []);
  return (
    <>
      <SaveStatus />
      <LoadWatch />
    </>
  );
}
