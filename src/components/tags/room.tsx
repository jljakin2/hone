"use client";

import { cn } from "cn";
import { useLayoutEffect, useRef, useState } from "react";

// The list runs in as many columns as the screen has room for, each as wide
// as the longest name needs and no taller than the screen, so reading from A
// to Z never means scrolling down one column and back up for the next. Tags
// past one screenful go on in a second set of the same columns, under a line
// that says which tags they are.
export const columnGap = 24;
const rowHeight = 37;
/** A row around its name: its padding, the menu, the count and the gaps between them. */
const rowChrome = 112;
const nameWidthMax = 280;
const columnWidthMin = 232;
const columnsMax = 5;
/** One column alone is given this much: a name and its count stay in one glance. */
const oneColumnWidth = 560;
const footRoom = 24;
/** The Tags page's title, search and headings, above its list. */
const headHeight = 78;

/** The room the list has: how wide a column is, how many fit across and how many rows fit down. */
export type Room = { width: number; column: number; across: number; down: number };

export const blockWidth = (room: Room, columns: number) =>
  columns === 1 ? Math.min(room.width, oneColumnWidth) : columns * room.column + (columns - 1) * columnGap;

/** Measures the room, again whenever the window, the fonts or the longest name change. */
export function useRoom(frame: React.RefObject<HTMLElement | null>, longest: string) {
  const [room, setRoom] = useState<Room | null>(null);
  useLayoutEffect(() => {
    const within = frame.current;
    if (!within) return;
    const measure = () => {
      const width = within.clientWidth;
      const probe = document.createElement("span");
      probe.className = "invisible absolute text-sm font-medium whitespace-nowrap";
      probe.textContent = longest;
      within.append(probe);
      const name = Math.min(Math.ceil(probe.getBoundingClientRect().width) + 1, nameWidthMax);
      probe.remove();
      const column = Math.max(columnWidthMin, name + rowChrome);
      const phone = window.matchMedia("(max-width: 767.98px)").matches;
      const across = phone ? 1 : Math.max(1, Math.min(columnsMax, Math.floor((width + columnGap) / (column + columnGap))));
      // Where the list starts on the page, whatever it is scrolled to.
      const top = within.getBoundingClientRect().top + window.scrollY + headHeight;
      const down = Math.max(6, Math.floor((window.innerHeight - top - footRoom) / rowHeight));
      setRoom((now) =>
        now && now.width === width && now.column === column && now.across === across && now.down === down ? now : { width, column, across, down },
      );
    };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(within);
    window.addEventListener("resize", measure);
    void document.fonts.ready.then(measure);
    return () => {
      watch.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [frame, longest]);
  return room;
}

/** How many columns a number of tags is shown in. */
export const columnsFor = (room: Room | null, count: number) => (room ? Math.max(1, Math.min(room.across, Math.ceil(count / room.down))) : 1);

/** The name to measure a column by: the longest by letters, which is close enough. */
export const longestOf = (names: string[]) => names.reduce((longest, name) => (name.length > longest.length ? name : longest), "");

/**
 * Around a tag's own page: as wide as the Tags page's list and centred as it
 * is, so the title starts where "Tags" did and going in and out moves nothing
 * sideways. What is under the title stays a reading column.
 */
export function ListWide({ names, children }: { names: string[]; children: React.ReactNode }) {
  const frame = useRef<HTMLDivElement>(null);
  const room = useRoom(frame, longestOf(names));
  return (
    <div ref={frame} className="flex w-full flex-1 flex-col">
      <div
        className={cn("mx-auto flex w-full flex-1 flex-col", !room && "invisible")}
        style={{ maxWidth: room ? blockWidth(room, columnsFor(room, names.length)) : undefined }}
      >
        <div className="flex w-full max-w-3xl flex-1 flex-col gap-6">{children}</div>
      </div>
    </div>
  );
}
