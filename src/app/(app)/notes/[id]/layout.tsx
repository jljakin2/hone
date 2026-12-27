import { Suspense } from "react";

import { NoteCrumb } from "@/components/library/note-crumb";
import { NoteBarEnd } from "@/components/notes/note-bar-end";
import { GivesWay } from "@/components/shell/bar-status";
import { PageBar, PageBody } from "@/components/shell/page";

/**
 * An open note under the one bar: the list the note is kept in, as the way back, then its title.
 * The bar's right end is left for the note's own controls, and the note's
 * page runs to every edge under it, with its own column in the middle.
 */
export default function NoteLayout({ children, params }: LayoutProps<"/notes/[id]">) {
  return (
    <>
      <PageBar
        type="wide"
        heading={false}
        title={
          <GivesWay>
            <Suspense>
              <NoteCrumb params={params} />
            </Suspense>
          </GivesWay>
        }
        end={<NoteBarEnd />}
      />
      <PageBody type="canvas">{children}</PageBody>
    </>
  );
}
