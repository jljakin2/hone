import { Page } from "@/components/shell/page";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

/** Where this browser keeps how wide the Tags list was drawn last. */
export const tagsWidthKey = "hone:tags-width";

// The list is as wide as its columns, which depend on the tags. This, run as
// the page is parsed, gives the skeleton just before it the width the list had
// last time, before it is painted, so the title does not move when the tags arrive.
const holdWidth = `(function (block) {
  try {
    var kept = Number(localStorage.getItem("${tagsWidthKey}"));
    if (kept > 0) block.style.maxWidth = kept + "px";
  } catch (e) {}
})(document.currentScript.previousElementSibling);`;

/** The Tags list's place while the tags are read: its title, its action and its rows, where they will be. */
export function TagsBodySkeleton() {
  return (
    <div className="flex w-full flex-1 flex-col">
      <div className="mx-auto flex w-full max-w-140 flex-1 flex-col gap-6">
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="flex flex-1 text-xl font-semibold tracking-tight">Tags</h1>
            <Skeleton aria-hidden="true" className="h-7 w-22" />
          </div>
          <div aria-hidden="true" className="flex h-6 items-center justify-between pb-1 ps-1 md:pe-1">
            <Skeleton className="h-3 w-8" />
            <Skeleton className="h-3 w-10" />
          </div>
        </div>
        <div aria-hidden="true" className="-mt-5 flex flex-col">
          {["w-24", "w-32", "w-20", "w-28", "w-16", "w-24"].map((width, row) => (
            <div key={row} className="flex min-h-11 items-center justify-between pb-px ps-3 pe-3 md:min-h-9">
              <Skeleton className={cn("h-3.5", width)} />
              <Skeleton className="h-3 w-4" />
            </div>
          ))}
        </div>
      </div>
      <script dangerouslySetInnerHTML={{ __html: holdWidth }} />
    </div>
  );
}

/** The whole Tags page before its tags have come. */
export function TagsSkeleton() {
  return (
    <Page type="wide" className="md:max-w-none" heading={false} title="Tags">
      <TagsBodySkeleton />
    </Page>
  );
}
