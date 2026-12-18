/**
 * What can be done to a field the writer types in from outside it: words put
 * in at the cursor, as if typed, and one character taken back. A textarea or
 * a text input does this itself; the Markdown editor registers how it does.
 * This file holds no editor code, so the inbox's held keys can reach the
 * editor without loading it.
 */
export type TextHandle = {
  insert(text: string): void;
  /** Backspace, as the old held-key replay did it in a textarea: the character before the selection goes with it. */
  deleteBackward(): void;
};

const handles = new WeakMap<Element, TextHandle>();

/** The editor says how words reach it, for as long as it is mounted. */
export function registerTextHandle(element: Element, handle: TextHandle): () => void {
  handles.set(element, handle);
  return () => {
    if (handles.get(element) === handle) handles.delete(element);
  };
}

function fieldHandle(field: HTMLInputElement | HTMLTextAreaElement): TextHandle {
  return {
    insert(text) {
      field.setRangeText(text, field.selectionStart ?? field.value.length, field.selectionEnd ?? field.value.length, "end");
      field.dispatchEvent(new Event("input", { bubbles: true }));
    },
    deleteBackward() {
      const start = field.selectionStart ?? 0;
      if (start <= 0) return;
      field.setRangeText("", start - 1, field.selectionEnd ?? start, "end");
      field.dispatchEvent(new Event("input", { bubbles: true }));
    },
  };
}

/** How to type into this element, if it takes typed words. */
export function textHandleOf(element: Element | null): TextHandle | null {
  if (element instanceof HTMLTextAreaElement) return fieldHandle(element);
  if (element instanceof HTMLInputElement) {
    return ["text", "search", "email", "url", ""].includes(element.type) ? fieldHandle(element) : null;
  }
  return element ? (handles.get(element) ?? null) : null;
}
