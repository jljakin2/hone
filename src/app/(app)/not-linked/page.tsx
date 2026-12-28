import type { Metadata } from "next";
import { Suspense } from "react";

import { LeftLink, NotLinkedCount, NotLinkedList, NotLinkedSkeleton } from "@/components/library/not-linked";
import { unlinkedBody } from "@/components/library/unlinked-frame";
import { SuggestAsIGo } from "@/components/notes/suggest-as-i-go";
import { Page } from "@/components/shell/page";
import { notLinked } from "@/lib/notes/note-input";

export const metadata: Metadata = { title: `${notLinked.label} · Hone` };

export default function NotLinkedPage() {
  return (
    <Page
      type="list"
      bar="canvas"
      className={unlinkedBody}
      title={notLinked.label} icon="not linked"
      count={
        <Suspense>
          <NotLinkedCount />
        </Suspense>
      }
      controls={
        <>
          {/* A narrower window shows the list alone, and has the switch under each note. */}
          <SuggestAsIGo className="px-step-2 max-lg:hidden" />
          <Suspense>
            <LeftLink />
          </Suspense>
        </>
      }
    >
      <Suspense fallback={<NotLinkedSkeleton />}>
        <NotLinkedList />
      </Suspense>
    </Page>
  );
}
