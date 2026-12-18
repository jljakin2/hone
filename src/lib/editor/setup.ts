import { history } from "@codemirror/commands";
import { EditorState, type EditorStateConfig, type Extension } from "@codemirror/state";

import { livePreview } from "./live-preview";
import { markdownLanguage } from "./markdown";
import { slashField } from "./slash";

/**
 * What every editor state holds, with or without a view: the Markdown parse,
 * the live preview, the slash menu and undo.
 *
 * Lines are split on "\n" alone, so a carriage return stays in the text as a
 * character: a note with Windows line endings comes out of the editor byte for byte as it
 * went in, where CodeMirror's default would rejoin every line with "\n".
 */
export const core: Extension = [EditorState.lineSeparator.of("\n"), markdownLanguage.extension, livePreview, slashField, history()];

export function editorState({
  doc,
  selection,
  extensions = [],
}: {
  doc: string;
  selection?: EditorStateConfig["selection"];
  extensions?: Extension;
}): EditorState {
  return EditorState.create({ doc, selection, extensions: [core, extensions] });
}
