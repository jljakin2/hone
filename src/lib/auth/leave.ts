import { clearKept } from "@/components/inbox/capture-store";
import { callOffSending } from "@/components/inbox/upload";

/**
 * Signs the writer out of this browser. While they are still signed in, images
 * on their way are called off and cleaned up, for a second at most; then
 * nothing typed here unsaved is kept for whoever signs in next. Sign-in opens
 * as a fresh page, so nothing of theirs is left running in this one.
 */
export async function leave() {
  await callOffSending();
  clearKept();
  await fetch("/sign-out", { method: "POST" }).catch(() => undefined);
  // A full load, not the router: it drops this page's state and any server
  // action still queued behind a slow save, which the router would wait on.
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination
  window.location.assign("/sign-in");
}
