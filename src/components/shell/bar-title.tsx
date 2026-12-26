"use client";

import { useEffect, useState } from "react";

// How much of a long title's end is kept when its middle gives way.
const tailLetters = 12;

/**
 * What is open, in the bar. A title too long for the bar is cut in its
 * middle, so its start and its end both stay readable. With `follow` it reads
 * the page's own title field as the writer types in it.
 */
export function BarTitle({
  title,
  untitled = "Untitled",
  follow,
  cut = "middle",
}: {
  title: string;
  untitled?: string;
  follow?: string;
  /** Where a title too long for the bar gives way. A sentence, such as an essay's claim, is cut at its end: cut in the middle it breaks inside a word. */
  cut?: "middle" | "end";
}) {
  const [typed, setTyped] = useState<{ from: string; text: string } | null>(null);
  useEffect(() => {
    if (!follow) return;
    const input = (event: Event) => {
      const field = event.target;
      if ((field instanceof HTMLTextAreaElement || field instanceof HTMLInputElement) && field.matches(follow)) {
        setTyped({ from: title, text: field.value });
      }
    };
    document.addEventListener("input", input);
    return () => document.removeEventListener("input", input);
  }, [follow, title]);

  // What was typed stands until the server sends a title of its own.
  const text = (typed?.from === title ? typed.text : title).trim();
  if (!text) return <span className="truncate font-normal text-muted-foreground">{untitled}</span>;
  const split = cut === "middle" && text.length > tailLetters * 2;
  return (
    <span className="flex min-w-0" title={text}>
      <span className="sr-only">{text}</span>
      <span aria-hidden="true" className="truncate whitespace-pre">
        {split ? text.slice(0, -tailLetters) : text}
      </span>
      {split && (
        <span aria-hidden="true" className="shrink-0 whitespace-pre">
          {text.slice(-tailLetters)}
        </span>
      )}
    </span>
  );
}
