"use client";

import { Undo2Icon } from "lucide-react";
import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";

import type { NoteRow } from "@/components/library/note-rows";
import { showStatus, type Status, useStatus } from "@/components/shell/bar-status";
import { setGone } from "@/components/shell/count";
import { ListEmpty } from "@/components/shell/list-empty";
import { Rows } from "@/components/shell/row";
import { buttonVariants } from "@/components/ui/button";
import { leaveUnlinked, putBackUnlinked, type LinkResult } from "@/lib/notes/actions";
import { leftUnlinked } from "@/lib/notes/note-input";
import { cn } from "@/lib/utils";

// Left unlinked on the page and not yet in the number the server sent, for the link in the bar beside it.
let leftHere = 0;
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function setLeftHere(count: number) {
  if (leftHere === count) return;
  leftHere = count;
  for (const listener of listeners) listener();
}

/** In the bar of "Not linked yet": the way to those left unlinked, once there are any. A phone's bar has no room for it beside an Undo. */
export function LeftUnlinkedLink({ count }: { count: number }) {
  const all = count + useSyncExternalStore(subscribe, () => leftHere, () => 0);
  const saying = useStatus() !== null;
  if (!all) return null;
  return (
    <Link href={leftUnlinked.href} className={cn(buttonVariants({ variant: "bar", size: "bar-tab" }), saying && "max-md:hidden")}>
      {leftUnlinked.label}
      <span className="text-caption tabular-nums">{all.toLocaleString("en-GB")}</span>
    </Link>
  );
}

const saved = (action: Promise<LinkResult>) => action.catch((): LinkResult => ({ error: "That didn't save. Try again." }));

/** Every primitive left unlinked, each with the way to put it back on the list. */
export function LeftUnlinkedRows({ rows, now }: { rows: NoteRow[]; now: number }) {
  // Put back here and not yet gone from the list the server sends.
  const [gone, setGoneIds] = useState<ReadonlySet<string>>(new Set());
  const [sent, setSent] = useState(rows);
  if (sent !== rows) {
    setSent(rows);
    // One that has gone from the list may be left unlinked again later.
    setGoneIds(new Set(rows.filter((row) => gone.has(row.id)).map((row) => row.id)));
  }
  const hidden = rows.filter((row) => gone.has(row.id)).length;

  useEffect(() => {
    setGone(hidden);
    return () => setGone(0);
  }, [hidden]);
  useEffect(() => () => showStatus(null), []);

  const mark = (id: string, out: boolean) =>
    setGoneIds((ids) => {
      const next = new Set(ids);
      if (out) next.add(id);
      else next.delete(id);
      return next;
    });

  async function putBack(id: string) {
    const status: Status = { message: "Put back.", undo: () => void undo() };
    mark(id, true);
    showStatus(status);
    const result = await saved(putBackUnlinked(id));
    if (!result.error) return;
    mark(id, false);
    showStatus({ message: result.error, tone: "error" });

    async function undo() {
      mark(id, false);
      showStatus(null);
      const result = await saved(leaveUnlinked(id));
      if (!result.error) return;
      mark(id, true);
      showStatus({ message: result.error, tone: "error" });
    }
  }

  const shown = rows.filter((row) => !gone.has(row.id));
  if (!shown.length) return <ListEmpty>No primitives left unlinked.</ListEmpty>;
  return (
    <Rows
      label={leftUnlinked.label}
      sections={[{ id: "left-unlinked", items: shown.map((row) => ({ ...row, removable: true })) }]}
      now={now}
      onRemove={(row) => void putBack(row.id)}
      removal={{ label: "Put back", icon: <Undo2Icon aria-hidden="true" strokeWidth={1.5} />, plain: true }}
    />
  );
}
