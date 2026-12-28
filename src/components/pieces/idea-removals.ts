import { offerUndo } from "@/components/tags/undo";
import { toast } from "@/components/ui/toast";

/**
 * Ideas the writer has taken out and can still take back. Each waits its own
 * time, and leaves the server only when that time is up: its card, its arrows
 * and the paragraph under it go with it there, and nothing could bring those
 * back. The wait is kept outside the list, and its offer is a toast of its
 * own, so the Undo follows the writer through the essay's other steps and
 * nothing else said there takes its place. Leaving the page ends the wait: a
 * removal still held is kept on this device and sent then, so a reload never
 * brings an idea back.
 */
export type Removal<Row> = {
  pieceId: string;
  row: Row & { id: string };
  /** Where it stood in the list. */
  index: number;
};

type Waiting = Removal<unknown> & { timer: ReturnType<typeof setTimeout>; send: () => void };

const waiting = new Map<string, Waiting>();
// The list on screen, if one is: it puts back what is taken back.
let restore: ((back: Removal<unknown>[]) => void) | null = null;
// Taken back while no list was on screen: put back when one is again.
let returned: Removal<unknown>[] = [];
let offer: string | null = null;

function say() {
  if (offer) toast.close(offer);
  const count = waiting.size;
  offer = count
    ? offerUndo({
        title: count === 1 ? "Idea removed" : `${count} ideas removed`,
        undo: takeBack,
        // Closing the toast gives the Undo up; the idea goes when its time is up, as it would have.
        dismiss: count === 1 ? "Dismiss, the idea stays removed" : "Dismiss, the ideas stay removed",
      })
    : null;
}

function takeBack() {
  const back = [...waiting.values()];
  for (const one of back) clearTimeout(one.timer);
  waiting.clear();
  say();
  // Last out, first back: each returns to where it stood when it left.
  back.reverse();
  if (restore) restore(back);
  else returned.push(...back);
}

/** The page is being left, or put away on a phone, which may never come back to it: every removal goes now. */
function sendAll() {
  const due = [...waiting.values()];
  if (!due.length) return;
  for (const one of due) clearTimeout(one.timer);
  waiting.clear();
  say();
  for (const one of due) one.send();
}

if (typeof window !== "undefined") {
  window.addEventListener("pagehide", sendAll);
  document.addEventListener("visibilitychange", () => document.visibilityState === "hidden" && sendAll());
}

/** Holds a removal for `wait` milliseconds, then sends it; the bar offers it back meanwhile. */
export function holdRemoval<Row>(removal: Removal<Row>, wait: number, send: () => void) {
  const { id } = removal.row;
  const timer = setTimeout(() => {
    const due = waiting.get(id);
    waiting.delete(id);
    say();
    due?.send();
  }, wait);
  waiting.set(id, { ...removal, timer, send });
  say();
}

/** The removals of this essay still waiting. */
export function removalsOf<Row>(pieceId: string) {
  return [...waiting.values()].filter((one) => one.pieceId === pieceId) as unknown as (Removal<Row> & { send: () => void })[];
}

/**
 * The list on screen takes over this essay's removals: it sends each with
 * `send` and puts back what the writer takes back. What it returns hands them
 * on as the list leaves the screen, to be sent with `sendAway` from then on.
 */
export function ownRemovals<Row>(
  pieceId: string,
  send: (removal: Removal<Row>) => void,
  sendAway: (removal: Removal<Row>) => void,
  putBack: (back: Removal<Row>[]) => void,
) {
  const mine = (one: Removal<unknown>) => one as Removal<Row>;
  const take = (how: (removal: Removal<Row>) => void) => {
    for (const one of waiting.values()) if (one.pieceId === pieceId) one.send = () => how(mine(one));
  };
  take(send);
  const mounted = (back: Removal<unknown>[]) => putBack(back.filter((one) => one.pieceId === pieceId).map(mine));
  restore = mounted;
  const mineBack = returned.filter((one) => one.pieceId === pieceId);
  returned = returned.filter((one) => one.pieceId !== pieceId);
  if (mineBack.length) mounted(mineBack);
  return () => {
    take(sendAway);
    if (restore === mounted) restore = null;
  };
}
