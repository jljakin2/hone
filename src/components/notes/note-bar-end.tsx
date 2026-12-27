/**
 * The room the note's controls take at the right end of the page's bar (see
 * `BarEnd` in note-page.tsx), kept clear in the bar so a long title gives way
 * before it reaches them.
 */
export function NoteBarEnd() {
  // More of it where the note has its steps too.
  return <div aria-hidden="true" className="w-28 shrink-0 [html:has([data-note-steps])_&]:w-46" />;
}
