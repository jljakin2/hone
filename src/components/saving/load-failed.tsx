"use client";

import { RotateCwIcon, WifiOffIcon } from "lucide-react";
import { useEffect, useSyncExternalStore } from "react";

import { Alert, AlertAction, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

function onConnection(listener: () => void) {
  window.addEventListener("online", listener);
  window.addEventListener("offline", listener);
  return () => {
    window.removeEventListener("online", listener);
    window.removeEventListener("offline", listener);
  };
}

// The page's failure to load, for what sits over the page: the capture says it too, with the same Retry.
let failure: { retry: () => void; slow: boolean } | null = null;
const failureListeners = new Set<() => void>();

function onFailure(listener: () => void) {
  failureListeners.add(listener);
  return () => failureListeners.delete(listener);
}

function setFailure(next: typeof failure) {
  failure = next;
  for (const listener of failureListeners) listener();
}

/**
 * Inside a dialog open over a page that could not load, such as the capture:
 * the same message in one line, and the same Retry, so the dialog never hides
 * them. Nothing while the page under it is fine.
 */
export function LoadFailedLine() {
  const failed = useSyncExternalStore(
    onFailure,
    () => failure,
    () => null,
  );
  if (!failed) return null;
  return (
    <p role="alert" data-slot="load-failed-line" className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground text-pretty">
      {failed.slow ? "The page behind this is taking too long to load." : "The page behind this didn’t load."} Your words are kept on this device.
      <Button size="xs" variant="outline" onClick={failed.retry}>
        Retry
      </Button>
    </p>
  );
}

/**
 * The one way the app says a page could not load: what happened, and Retry.
 * Used by every route's error boundary and wherever a page is still waiting
 * after about eight seconds, so a page is never an endless placeholder. It retries
 * by itself when the connection comes back.
 */
export function LoadFailed({ retry, slow = false }: { retry: () => void; slow?: boolean }) {
  const online = useSyncExternalStore(
    onConnection,
    () => navigator.onLine,
    () => true,
  );

  useEffect(() => {
    window.addEventListener("online", retry);
    const mine = { retry, slow };
    setFailure(mine);
    return () => {
      window.removeEventListener("online", retry);
      if (failure === mine) setFailure(null);
    };
  }, [retry, slow]);

  return (
    <Alert data-slot="load-failed" className="max-w-xl">
      <WifiOffIcon aria-hidden="true" />
      <AlertTitle>{slow ? "This page is taking too long to load" : "This page didn’t load"}</AlertTitle>
      <AlertDescription>
        {online ? (slow ? "Hone’s server hasn’t answered yet." : "Hone’s server didn’t answer.") : "You’re offline."} Words you typed are kept on this device until they’re saved.
      </AlertDescription>
      <AlertAction>
        <Button size="sm" variant="outline" onClick={retry}>
          <RotateCwIcon data-icon="inline-start" />
          Retry
        </Button>
      </AlertAction>
    </Alert>
  );
}
