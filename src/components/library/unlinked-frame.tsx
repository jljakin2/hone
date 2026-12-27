import { cn } from "@/lib/utils";

/** For the body of "Not linked yet": the list's column in a narrow window, and the whole page once a note stands beside the list. */
export const unlinkedBody = "lg:max-w-none lg:p-0 xl:p-0";

/** From 64rem up the list and the note fill the screen under the bar, each scrolling by itself. */
export const deskClass = "flex flex-1 lg:h-[calc(100dvh-var(--spacing-under-bar))] lg:flex-none";

export const listPaneClass = cn(
  "flex min-w-0 flex-1 flex-col",
  // The rows' marks hang in the margin before them.
  "lg:w-72 lg:flex-none lg:overflow-y-auto lg:overscroll-contain lg:border-e lg:ps-11 lg:pe-step-3 lg:py-step-2 xl:w-80 min-[100rem]:w-md",
);

/** With nothing on the list there is no note to stand beside it. */
export const emptyPaneClass = "flex min-w-0 flex-1 flex-col lg:px-11 lg:py-step-2";
