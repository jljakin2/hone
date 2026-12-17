import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { AppSidebar } from "@/components/app-frame/app-sidebar";
import { FrameColumn } from "@/components/app-frame/frame-column";
import { CaptureKey } from "@/components/inbox/capture-key";
import { CaptureScope } from "@/components/inbox/capture-scope";
import { InboxCapture } from "@/components/inbox/pile";
import { SendKeptNotes } from "@/components/notes/send-kept-notes";
import {
  frameHeaderClass,
  FrameSkeleton,
  sidebarCookie,
} from "@/components/app-frame/frame-skeleton";
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { countInbox } from "@/lib/notes/queries";
import { listPieces } from "@/lib/pieces/queries";
import { createClient } from "@/lib/supabase/server";

// How many essays in progress the sidebar lists under Essays.
const sidebarPieces = 5;

/**
 * The collapsible sidebar beside the page, open unless the writer last closed
 * it. The cookie is read first, so the skeleton shown while the rest loads
 * already has the sidebar the way the writer left it.
 */
export async function AppFrame({ children }: { children: React.ReactNode }) {
  const cookieStore = await cookies();
  const open = cookieStore.get(sidebarCookie)?.value !== "false";

  return (
    <SidebarProvider defaultOpen={open}>
      <Suspense fallback={<FrameSkeleton />}>
        <FrameContent>{children}</FrameContent>
      </Suspense>
    </SidebarProvider>
  );
}

/** The sidebar and the page. Must sit inside a SidebarProvider. */
export async function FrameContent({ children }: { children: React.ReactNode }) {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  if (!auth?.claims) redirect("/sign-in");
  // The count and the essays are extras: if either fails to load, the sidebar
  // goes without it rather than taking every page, and the way to sign out, down.
  const [{ data: workspace }, inboxCount, pieces] = await Promise.all([
    supabase.from("workspaces").select("id, name").limit(1).maybeSingle(),
    countInbox(supabase).catch(() => 0),
    listPieces(supabase, { limit: sidebarPieces }).catch(() => []),
  ]);

  return (
    <>
      <CaptureKey />
      {workspace && (
        <>
          <CaptureScope user={auth.claims.sub} workspace={workspace.id} />
          <SendKeptNotes scope={`${auth.claims.sub}:${workspace.id}`} />
        </>
      )}
      <AppSidebar
        workspaceName={workspace?.name ?? "Workspace"}
        memberEmail={auth.claims.email ?? "You"}
        inboxCount={inboxCount}
        pieces={pieces.map(({ id, claim }) => ({ id, claim }))}
      />
      {/* SidebarInset is the page's <main>. */}
      <SidebarInset>
        <header className={frameHeaderClass}>
          <SidebarTrigger aria-label="Toggle sidebar" title="Toggle sidebar (Ctrl+B or ⌘B)" />
        </header>
        {/* The capture opens on any page, and what it catches lands in the inbox. */}
        <InboxCapture workspaceId={workspace?.id} inboxCount={inboxCount}>
          <FrameColumn>{children}</FrameColumn>
        </InboxCapture>
      </SidebarInset>
    </>
  );
}
