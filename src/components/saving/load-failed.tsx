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
    return () => window.removeEventListener("online", retry);
  }, [retry]);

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
