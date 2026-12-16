"use client";

import { useLayoutEffect } from "react";

import { closeScope, openScope } from "./capture-store";

/**
 * Tells the inbox whose words it keeps in this browser: the writer and
 * workspace signed in. Opened before any page's effects run, so the inbox
 * puts back only theirs.
 */
export function CaptureScope({ user, workspace }: { user: string; workspace: string }) {
  useLayoutEffect(() => {
    const scope = `${user}:${workspace}`;
    openScope(scope);
    return () => closeScope(scope);
  }, [user, workspace]);
  return null;
}
