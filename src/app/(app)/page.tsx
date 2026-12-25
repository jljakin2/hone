import type { Metadata } from "next";
import { Suspense } from "react";

import { Home, HomeSkeleton } from "@/components/home-screen/home";
import { Page } from "@/components/shell/page";

export const metadata: Metadata = { title: "Home · Hone" };

export default function HomePage() {
  return (
    <Page type="document" title="Home">
      <Suspense fallback={<HomeSkeleton />}>
        <Home />
      </Suspense>
    </Page>
  );
}
