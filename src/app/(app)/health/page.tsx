import type { Metadata } from "next";
import { Suspense } from "react";

import { HealthLists, HealthNumbers } from "@/components/health/health";
import { health } from "@/components/health/lists";
import { NumbersStrip } from "@/components/health/numbers-strip";
import { HealthPage, ListsSkeleton } from "@/components/health/pages";

export const metadata: Metadata = { title: `${health.label} · Hone` };

export default function Health() {
  return (
    <HealthPage
      numbers={
        <Suspense fallback={<NumbersStrip />}>
          <HealthNumbers />
        </Suspense>
      }
    >
      <Suspense fallback={<ListsSkeleton />}>
        <HealthLists />
      </Suspense>
    </HealthPage>
  );
}
