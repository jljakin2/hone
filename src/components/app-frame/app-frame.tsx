import { redirect } from "next/navigation";
import { cache, Suspense } from "react";

import { AppSidebar } from "@/components/app-frame/app-sidebar";
import { PhoneDock } from "@/components/app-frame/phone-dock";
import { PageSkeletonByPath } from "@/components/app-frame/page-skeleton-by-path";
import { FrameProvider } from "@/components/app-frame/frame-provider";
import { routeSkeletons } from "@/components/app-frame/route-skeletons";
import { CommandMenu } from "@/components/command-menu/command-menu";
import {
  FoldIfCollapsed,
  PageSkeleton,
  SidebarSkeleton,
  sidebarPieces,
} from "@/components/app-frame/frame-skeleton";
import { PaintGraphColours } from "@/components/graph/graph-colours";
import { CaptureKey } from "@/components/inbox/capture-key";
import { CaptureScope } from "@/components/inbox/capture-scope";
import { InboxCapture } from "@/components/inbox/pile";
import { NoteToasts } from "@/components/notes/note-delete";
import { SendKeptNotes } from "@/components/notes/send-kept-notes";
import { DoneMoment } from "@/components/pieces/done-moment";
import { SidebarInset } from "@/components/ui/sidebar";
import { countInbox } from "@/lib/notes/queries";
import { listPieces } from "@/lib/pieces/queries";
import { createClient } from "@/lib/supabase/server";

/**
 * The writer signed in and their workspace, read once a request. Every page's
 * own data is read through the same session, with row-level security deciding
 * what they can see.
 */
export const session = cache(async () => {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  if (!auth?.claims) redirect("/sign-in");
  const { data: workspace } = await supabase.from("workspaces").select("id, name").limit(1).maybeSingle();
  return { claims: auth.claims, workspace };
});

/**
 * The collapsible sidebar beside the page, open unless the writer last closed
 * it. The frame reads nothing on the server, so it is on screen with the first
 * bytes; the sidebar's data and the page stream in, each in its own place.
 * Each page brings its own bar and body (components/shell/page.tsx): the frame
 * holds no header and sets no width.
 */
export function AppFrame({ children }: { children: React.ReactNode }) {
  return (
    <FrameProvider>
      <Suspense
        fallback={
          <>
            <SidebarSkeleton />
            <FoldIfCollapsed />
          </>
        }
      >
        <FrameSidebar />
      </Suspense>
      {/* SidebarInset is the page's <main>. On a phone it stays clear of the screen's rounded sides and of the dock. */}
      <SidebarInset>
        <Suspense
          fallback={
            // Which skeleton depends on the address, which a page built ahead of time does not know: it comes with the request, an instant after the frame.
            <Suspense fallback={null}>
              <PageSkeletonByPath pages={routeSkeletons} fallback={<PageSkeleton />} />
            </Suspense>
          }
        >
          <FrameCapture>{children}</FrameCapture>
        </Suspense>
        {/* A deleted note's toast, with its Undo, at the foot of whatever page the writer is back on. */}
        <Suspense fallback={null}>
          <NoteToasts />
        </Suspense>
      </SidebarInset>
      <DoneMoment />
      <CommandMenu />
      <PhoneDock />
    </FrameProvider>
  );
}

/**
 * Whose captures the inbox keeps, opened before the page inside it: the inbox
 * puts back only the signed-in writer's words when it opens. The capture
 * opens on any page, and what it catches lands in the inbox.
 */
export async function FrameCapture({ children }: { children?: React.ReactNode }) {
  const { claims, workspace } = await session();
  return (
    <>
      <CaptureKey />
      <PaintGraphColours user={claims.sub} />
      {/* Without a workspace, as when the server did not answer, the capture still keeps the writer's words. */}
      <CaptureScope user={claims.sub} workspace={workspace?.id} />
      {workspace && <SendKeptNotes scope={`${claims.sub}:${workspace.id}`} />}
      <InboxCapture workspaceId={workspace?.id}>{children}</InboxCapture>
    </>
  );
}

/** The sidebar, with the workspace, the inbox count and the essays in progress. Must sit inside a SidebarProvider. */
export async function FrameSidebar() {
  const supabase = await createClient();
  // The count and the essays are extras: if either fails to load, the sidebar
  // goes without it rather than taking every page, and the way to sign out, down.
  const [{ claims, workspace }, inboxCount, pieces] = await Promise.all([
    session(),
    countInbox(supabase).catch(() => 0),
    listPieces(supabase, { limit: sidebarPieces, inProgress: true }).catch(() => []),
  ]);

  return (
    <>
      <AppSidebar
        workspaceName={workspace?.name ?? "Workspace"}
        memberEmail={claims.email ?? "You"}
        inboxCount={inboxCount}
        pieces={pieces.map(({ id, claim }) => ({ id, claim }))}
      />
      <FoldIfCollapsed />
    </>
  );
}
