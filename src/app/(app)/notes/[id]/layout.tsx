import { Suspense } from "react";

import { NoteCrumb } from "@/components/library/note-crumb";
import { PageBar, PageBody } from "@/components/shell/page";

/** An open note under the one bar, whose title is the way back to the list the note is kept in. */
export default function NoteLayout({ children, params }: LayoutProps<"/notes/[id]">) {
  return (
    <>
      <PageBar
        type="wide"
        heading={false}
        title={
          <Suspense>
            <NoteCrumb params={params} />
          </Suspense>
        }
      />
      <PageBody type="wide">{children}</PageBody>
    </>
  );
}
