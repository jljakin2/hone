"use client";

import { useLayoutEffect } from "react";

import { waitingScope } from "@/lib/kept-store";

import { closeScope, openScope } from "./capture-store";

/**
 * Tells the inbox whose words it keeps in this browser: the writer and
 * workspace signed in. Opened before any page's effects run, so the inbox
 * puts back only theirs. With no workspace, as when the server did not answer,
 * the writer's words are still kept and sent, and found again under their
 * workspace once it is known.
 */
export function CaptureScope({ user, workspace }: { user: string; workspace?: string }) {
  useLayoutEffect(() => {
    const scope = workspace ? `${user}:${workspace}` : waitingScope(user);
    openScope(scope);
    return () => closeScope(scope);
  }, [user, workspace]);
  return null;
}
