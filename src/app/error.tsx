"use client";

import { LoadFailed } from "@/components/saving/load-failed";

/** The app's frame, or a page outside it, could not load: the same message and Retry, alone on the page. */
export default function RootError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <main className="flex flex-1 items-center justify-center p-6">
      <LoadFailed retry={retry} />
    </main>
  );
}
