/**
 * The room the note's controls take at the right end of the page's bar (see
 * `BarEnd` in note-page.tsx), kept clear in the bar so a long title gives way
 * before it reaches them.
 */
export function NoteBarEnd() {
  return <div aria-hidden="true" className="ms-auto w-28 shrink-0" />;
}
