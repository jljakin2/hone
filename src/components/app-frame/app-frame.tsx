import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { signOut } from "@/app/auth/actions";
import { AppSidebar } from "@/components/app-frame/app-sidebar";
import {
  frameColumnClass,
  frameHeaderClass,
  FrameSkeleton,
  sidebarCookie,
} from "@/components/app-frame/frame-skeleton";
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { createClient } from "@/lib/supabase/server";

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
  const { data: workspace } = await supabase.from("workspaces").select("name").limit(1).maybeSingle();

  return (
    <>
      <AppSidebar
        workspaceName={workspace?.name ?? "Workspace"}
        memberEmail={auth.claims.email ?? "You"}
        signOut={signOut}
      />
      {/* SidebarInset is the page's <main>. */}
      <SidebarInset>
        <header className={frameHeaderClass}>
          <SidebarTrigger aria-label="Toggle sidebar" title="Toggle sidebar (Ctrl+B or ⌘B)" />
        </header>
        <div className={frameColumnClass}>{children}</div>
      </SidebarInset>
    </>
  );
}
