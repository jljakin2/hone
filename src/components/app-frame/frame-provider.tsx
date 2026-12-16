"use client";

import { useState, useSyncExternalStore } from "react";

import { leftCollapsed } from "@/components/app-frame/frame-skeleton";
import { SidebarProvider } from "@/components/ui/sidebar";

const subscribeToNothing = () => () => {};
const openInCookie = () => !leftCollapsed(document.cookie);
// The server does not read the cookie, so the frame can be sent at once: it draws the sidebar open.
const openOnServer = () => true;

/**
 * The sidebar's state for the frame: as the writer left it, read from the
 * cookie in the browser, until they open or collapse it. FoldIfCollapsed
 * matches the page the server sent to it before it is painted.
 */
export function FrameProvider({ children }: { children: React.ReactNode }) {
  const atLoad = useSyncExternalStore(subscribeToNothing, openInCookie, openOnServer);
  const [chosen, setChosen] = useState<boolean>();
  return (
    <SidebarProvider open={chosen ?? atLoad} onOpenChange={setChosen}>
      {children}
    </SidebarProvider>
  );
}
