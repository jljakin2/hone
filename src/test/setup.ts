import { vi } from "vitest";

// In unit tests a Markdown field (a note's body, the inbox capture, a
// paragraph of the Write step) stays the plain textarea it starts as, the
// field a page has until the editor loads, so tests of the pages around it
// type into a textarea. The editor's own tests (src/components/editor) load
// the real editor, and the browser suite runs every page with it.
vi.mock("@/components/editor/load", () => ({
  loadEditor: () => new Promise(() => {}),
  loadedEditor: () => null,
  onEditorLoaded: () => () => {},
  warmEditor: () => () => {},
}));
