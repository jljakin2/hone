import { clearKept } from "@/components/inbox/capture-store";
import { callOffSending } from "@/components/inbox/upload";
import { savedBeforeLeaving } from "@/lib/save-before-leaving";
import { unsentOnDevice } from "@/lib/kept-store";
import { retrySaves, saveSnapshot } from "@/lib/save-state";

/** What the page shows while the writer signs out (components/saving/leave-ask.tsx). */
type Host = {
  /** Asks whether to sign out with this many things not saved yet; `loose` if some are not kept on this device either. */
  ask: (unsent: number, loose: boolean) => Promise<boolean>;
  /** Says the sign-out did not reach the server, so the writer is still signed in. */
  failed: () => void;
};

let host: Host | null = null;

/** The page's way of asking and telling, until the returned function is called. */
export function onLeave(next: Host): () => void {
  host = next;
  return () => {
    if (host === next) host = null;
  };
}

// How long signing out waits for words on their way before it asks about them.
const sendWithin = 2500;
// How long it waits for the server to sign the writer out before saying it did not.
const signOutWithin = 8000;

/**
 * Signs the writer out of this browser, and never deletes their words. What
 * is not saved yet is sent first; if anything still is not, the writer is
 * asked, and it stays on this device under them, to go the next time they
 * sign in here. Images on their way are called off and cleaned up while still
 * signed in. If the sign-out does not reach the server, nothing changes and
 * the page says so. Sign-in opens as a fresh page, so nothing of theirs is
 * left running in this one.
 */
export async function leave() {
  retrySaves();
  await Promise.race([savedBeforeLeaving(), new Promise((resolve) => setTimeout(resolve, sendWithin))]);
  const save = saveSnapshot();
  // Everything unsent on this device, in whichever tab, or on this page alone where the device cannot keep it.
  const unsent = Math.max(save.unsent, unsentOnDevice());
  if (unsent > 0 && host && !(await host.ask(unsent, save.state === "unkept"))) return;

  await callOffSending();
  const out = await fetch("/sign-out", { method: "POST", signal: AbortSignal.timeout(signOutWithin) }).then(
    (response) => response.ok,
    () => false,
  );
  if (!out) return host?.failed();
  clearKept();
  // A full load, not the router: it drops this page's state and any server
  // action still queued behind a slow save, which the router would wait on.
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination
  window.location.assign("/sign-in");
}
