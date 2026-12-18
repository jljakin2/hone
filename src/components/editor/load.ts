type EditorModule = typeof import("./live-editor");

let loaded: EditorModule | null = null;
let loading: Promise<EditorModule> | null = null;
const listeners = new Set<() => void>();

/**
 * Loads the Markdown editor in its own piece of script, off the first paint
 * of every page. Until it is here, and if it never comes (offline, with the
 * piece not yet cached), a field is a plain textarea that keeps every word.
 */
export function loadEditor(): Promise<EditorModule> {
  loading ??= import("./live-editor").then(
    (module) => {
      loaded = module;
      for (const listener of listeners) listener();
      return module;
    },
    (error: unknown) => {
      // Tried again by the next field that asks.
      loading = null;
      throw error;
    },
  );
  return loading;
}

/** The editor, if it has loaded. */
export function loadedEditor(): EditorModule | null {
  return loaded;
}

/** Called once the editor has loaded. */
export function onEditorLoaded(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Starts loading the editor when the browser is idle, so the first field opened is ready for it. */
export function warmEditor(): () => void {
  const start = () => void loadEditor().catch(() => undefined);
  if (typeof requestIdleCallback === "function") {
    const handle = requestIdleCallback(start, { timeout: 3000 });
    return () => cancelIdleCallback(handle);
  }
  const timer = setTimeout(start, 1000);
  return () => clearTimeout(timer);
}
