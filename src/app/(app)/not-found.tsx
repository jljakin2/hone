import type { Metadata } from "next";
import { Suspense } from "react";

import { NotHere } from "@/components/shell/not-here";

export const metadata: Metadata = { title: "Not here · Hone" };

/** A primitive, an essay, a tag or a page that is not there: said inside the app's frame, with a way back. */
export default function AppNotFound() {
  return (
    // The words depend on the address, which comes with the request.
    <Suspense fallback={null}>
      <NotHere />
    </Suspense>
  );
}
