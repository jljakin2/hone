import type { Metadata } from "next";
import { Suspense } from "react";

import { Home } from "@/components/home-screen/home";
import { homeClass, HomeSkeleton } from "@/components/home-screen/home-view";
import { Page } from "@/components/shell/page";

export const metadata: Metadata = { title: "Home · Hone" };

export default function HomePage() {
  return (
    <Page type="list" title="Home" icon="home" className={homeClass}>
      <Suspense fallback={<HomeSkeleton />}>
        <Home />
      </Suspense>
    </Page>
  );
}
