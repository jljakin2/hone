"use client";

import { useEffect } from "react";

import { sendKeptCaptures } from "@/components/inbox/capture-store";
import { sendKeptPieces } from "@/components/pieces/piece-store";
import { onScope, openedScope } from "@/lib/kept-store";

import { LeaveAsk } from "./leave-ask";
import { LoadWatch } from "./load-watch";
import { SaveStatus } from "./save-status";

/**
 * On every signed-in page: says in one place whether the writer's words are
 * saved, says so when a page is still loading after about eight seconds, asks
 * before a sign-out that would leave words unsent, and sends the words of
 * atomic essays and captures this browser kept but never sent, as when a tab was closed or the connection lost, from whichever page
 * the writer opens next. A primitive's kept words are sent by SendKeptNotes.
 */
export function KeptWords() {
  useEffect(() => {
    // Once the app around the page says who is signed in, and again if that changes.
    const send = () => {
      sendKeptPieces();
      sendKeptCaptures();
    };
    if (openedScope()) send();
    return onScope(send);
  }, []);
  return (
    <>
      <SaveStatus />
      <LoadWatch />
      <LeaveAsk />
    </>
  );
}
