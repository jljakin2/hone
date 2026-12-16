/** Whether keys and pastes aimed at this element are the writer typing into it. */
export function isEditable(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
}

/** The image files in a paste or a drop. */
export function imageFiles(files: FileList | null | undefined): File[] {
  return [...(files ?? [])].filter((file) => file.type.startsWith("image/"));
}

/** Puts the cursor in the inbox's empty space, when the inbox is open. */
export function focusCapture(): boolean {
  const field = document.getElementById("capture");
  if (!field) return false;
  field.focus();
  return true;
}
