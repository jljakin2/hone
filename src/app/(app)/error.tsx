"use client";

import { LoadFailed } from "@/components/saving/load-failed";

/** A page in the app that could not load: said in the page's place, inside the frame, with Retry. */
export default function AppError({ retry }: { error: unknown; retry: () => void }) {
  return <LoadFailed retry={retry} />;
}
