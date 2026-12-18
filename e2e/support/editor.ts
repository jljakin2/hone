import type { Locator } from "@playwright/test";

/**
 * The Markdown a note's body or a capture holds, byte for byte. Until the
 * editor has loaded the field is a textarea; after, the text on screen hides
 * the marks, so the document is read from the editor itself. `cmTile` is how
 * CodeMirror 6.44 (pinned) ties its DOM to its view, as `EditorView.findFromDOM` reads it.
 */
export function markdownOf(field: Locator) {
  return field.evaluate((element) => {
    if (element instanceof HTMLTextAreaElement) return element.value;
    const tile = (element as HTMLElement & { cmTile?: { root?: { view?: { state: { doc: { toString(): string } } } } } })
      .cmTile;
    const view = tile?.root?.view;
    if (!view) throw new Error("Neither a textarea nor a loaded editor");
    return view.state.doc.toString();
  });
}

/** True once the field is the live editor rather than the textarea it starts as. */
export const isLiveEditor = (field: Locator) => field.evaluate((element) => element.classList.contains("cm-content"));

/** Selects from `anchor` to `head` in the field, a textarea or the editor, as a mouse would. */
export function selectIn(field: Locator, anchor: number, head = anchor) {
  return field.evaluate(
    (element, [from, to]) => {
      if (element instanceof HTMLTextAreaElement) {
        element.focus();
        element.setSelectionRange(Math.min(from, to), Math.max(from, to), from > to ? "backward" : "forward");
        return;
      }
      type View = { focus(): void; dispatch(spec: { selection: { anchor: number; head: number } }): void };
      const view = (element as HTMLElement & { cmTile?: { root?: { view?: View } } }).cmTile?.root?.view;
      if (!view) throw new Error("Neither a textarea nor a loaded editor");
      view.focus();
      view.dispatch({ selection: { anchor: from, head: to } });
    },
    [anchor, head],
  );
}
