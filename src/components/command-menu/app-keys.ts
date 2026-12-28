/**
 * The keys that work anywhere in Hone, written as `Keys` reads them, with
 * what each does. The command menu, the tooltips and the keys panel all show
 * these; the command menu's own listener binds them.
 */
export const appKeys = {
  menu: { label: "Search", keys: ["Mod-P", "Mod-K"] },
  newNote: { label: "New capture", keys: ["N"] },
  sidebar: { label: "Hide or show the sidebar", keys: ["Mod-\\"] },
  details: { label: "Hide or show the details panel", keys: ["Mod-Shift-\\"] },
  theme: { label: "Switch light and dark", keys: ["Mod-Shift-L"] },
  back: { label: "Go back", keys: ["Mod-["] },
  forward: { label: "Go forward", keys: ["Mod-]"] },
  shortcuts: { label: "Show these keys", keys: ["?"] },
  close: { label: "Close a menu or the capture", keys: ["Esc"] },
} satisfies Record<string, { label: string; keys: string[] }>;

/** The keys of "Not linked yet" on a computer (decision 0058). Its own page binds them. */
export const unlinkedKeys = {
  next: { label: "Next primitive", keys: ["J", "↓"] },
  previous: { label: "Previous primitive", keys: ["K", "↑"] },
  suggest: { label: "Suggest links", keys: ["S"] },
  add: { label: "Add suggestion 1, 2 or 3", keys: ["1", "2", "3"] },
  addAndStay: { label: "Add it and stay on the primitive", keys: ["Shift-1"] },
  dismiss: { label: "Dismiss the first suggestion", keys: ["X"] },
  leave: { label: "Leave unlinked", keys: ["L"] },
  undo: { label: "Undo", keys: ["Z"] },
  read: { label: "Read on", keys: ["Space"] },
  open: { label: "Open the primitive", keys: ["Enter"] },
} satisfies Record<string, { label: string; keys: string[] }>;
