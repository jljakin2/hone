import { Suspense } from "react";

import { EssayPage } from "@/components/pieces/essay-page";
import {
  IdeasSkeleton,
  IdeasStep,
  pieceTitle,
} from "@/components/pieces/screens";

export const generateMetadata = pieceTitle("Ideas");

export default function IdeasPage({ params }: PageProps<"/pieces/[id]">) {
  return (
    // One column: the claim's first guess as the page's first line, and the loose ideas under it.
    <EssayPage className="gap-step-5">
      {/* The heading is in the placeholder too, so it shows at once, and not on the page that says the piece is not found. */}
      <Suspense
        fallback={
          <>
            <h1 className="sr-only">Ideas</h1>
            <IdeasSkeleton />
          </>
        }
      >
        <h1 className="sr-only">Ideas</h1>
        <IdeasStep params={params} />
      </Suspense>
    </EssayPage>
  );
}
