/** Whether keys and pastes aimed at this element are the writer typing into it. */
export function isEditable(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
}

/** The image files in a paste or a drop. */
export function imageFiles(files: FileList | null | undefined): File[] {
  return [...(files ?? [])].filter((file) => file.type.startsWith("image/"));
}

let opener: (() => void) | null = null;
// When N was pressed before the inbox's capture could open: it opens once it
// can, unless the writer has gone somewhere else in the meantime.
let waiting: number | null = null;
const waitFor = 5000;

/** The inbox says how its capture opens, for as long as it is on the page. */
export function onOpenCapture(open: () => void): () => void {
  opener = open;
  if (waiting !== null && Date.now() - waiting < waitFor) open();
  waiting = null;
  return () => {
    if (opener === open) opener = null;
  };
}

/**
 * Opens the inbox's capture, when the inbox is the page shown. From any other
 * page it says no, and the capture opens once the inbox the writer is sent to
 * has come.
 */
export function openCapture(): boolean {
  if (opener) {
    opener();
    return true;
  }
  waiting = Date.now();
  return location.pathname === "/inbox";
}
