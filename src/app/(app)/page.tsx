import type { Metadata } from "next";
import { Suspense } from "react";

import { Home, HomeSkeleton } from "@/components/home-screen/home";

export const metadata: Metadata = { title: "Home · Hone" };

export default function HomePage() {
  return (
    <>
      <h1 className="text-xl font-semibold tracking-tight text-balance">Home</h1>
      <Suspense fallback={<HomeSkeleton />}>
        <Home />
      </Suspense>
    </>
  );
}
