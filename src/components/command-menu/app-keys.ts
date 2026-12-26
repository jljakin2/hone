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
