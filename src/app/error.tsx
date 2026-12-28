"use client";

import { Logo } from "@/components/brand/logo";
import { LoadFailed } from "@/components/saving/load-failed";

/** The app's frame, or a page outside it, could not load: the same message and Retry, alone on the page. */
export default function RootError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-step-5 p-step-5">
      <Logo variant="mark" className="h-6" />
      <LoadFailed retry={retry} />
    </main>
  );
}
