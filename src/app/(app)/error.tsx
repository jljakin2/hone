"use client";

import { LoadFailed } from "@/components/saving/load-failed";
import { Page } from "@/components/shell/page";

/** A page in the app that could not load: said in the page's place, inside the frame and under its bar, with Retry. */
export default function AppError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <Page type="document" heading={false} title="">
      <LoadFailed retry={retry} />
    </Page>
  );
}
