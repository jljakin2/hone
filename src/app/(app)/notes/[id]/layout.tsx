import { Suspense } from "react";

import { NoteCrumb } from "@/components/library/note-crumb";
import { PageBar, PageBody } from "@/components/shell/page";

/**
 * An open note under the one bar: the list the note is kept in, as the way back, then its title.
 * The bar's right end is left for the note's own controls.
 */
export default function NoteLayout({ children, params }: LayoutProps<"/notes/[id]">) {
  return (
    <>
      <PageBar
        type="wide"
        heading={false}
        end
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
