"use client";

import { useEffect, useRef, useState } from "react";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { onLeave } from "@/lib/auth/leave";

type Asking = { unsent: number; loose: boolean } | "failed" | null;

/**
 * What signing out asks and tells (lib/auth/leave.ts): with words not saved
 * yet, whether to sign out anyway, and that they stay on this device; and
 * that a sign-out which did not reach the server left the writer signed in.
 */
export function LeaveAsk() {
  const [asking, setAsking] = useState<Asking>(null);
  const answer = useRef<(leave: boolean) => void>(undefined);

  useEffect(
    () =>
      onLeave({
        ask: (unsent, loose) =>
          new Promise((resolve) => {
            answer.current = resolve;
            setAsking({ unsent, loose });
          }),
        failed: () => setAsking("failed"),
      }),
    [],
  );

  function close(leave: boolean) {
    answer.current?.(leave);
    answer.current = undefined;
    setAsking(null);
  }

  const things = asking && asking !== "failed" ? asking.unsent : 0;

  return (
    <AlertDialog open={asking !== null} onOpenChange={(open) => !open && close(false)}>
      <AlertDialogContent data-slot="leave-ask">
        {asking === "failed" ? (
          <>
            <AlertDialogHeader>
              <AlertDialogTitle>You’re still signed in</AlertDialogTitle>
              <AlertDialogDescription>
                Hone’s server didn’t answer, so nothing was signed out. Try again once you’re back online.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>OK</AlertDialogCancel>
            </AlertDialogFooter>
          </>
        ) : (
          <>
            <AlertDialogHeader>
              <AlertDialogTitle>{things === 1 ? "1 thing is not saved yet" : `${things} things are not saved yet`}</AlertDialogTitle>
              <AlertDialogDescription>
                {asking && asking.loose
                  ? "Sign out anyway? This device can’t keep a copy of some of it, so those words would be lost."
                  : `Sign out anyway? ${things === 1 ? "It stays" : "They stay"} on this device for you.`}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Stay signed in</AlertDialogCancel>
              <AlertDialogAction variant={asking && asking.loose ? "destructive" : "default"} onClick={() => close(true)}>
                Sign out
              </AlertDialogAction>
            </AlertDialogFooter>
          </>
        )}
      </AlertDialogContent>
    </AlertDialog>
  );
}
