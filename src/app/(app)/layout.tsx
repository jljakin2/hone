import { Suspense } from "react";

import { AppFrame } from "@/components/app-frame/app-frame";
import { FrameSkeleton } from "@/components/app-frame/frame-skeleton";
import { SidebarProvider } from "@/components/ui/sidebar";

/**
 * Every signed-in page sits in the app frame. Until the sidebar cookie is read,
 * the skeleton shows the sidebar open, as it is by default.
 */
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense
      fallback={
        <SidebarProvider>
          <FrameSkeleton />
        </SidebarProvider>
      }
    >
      <AppFrame>{children}</AppFrame>
    </Suspense>
  );
}
