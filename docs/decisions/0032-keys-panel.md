# 0032: The keys panel

Date: 2026-12-20. The owner's request: "Can we get a question icon or something that explains all the hot keys and what they do? Just a quick menu?"

**Chosen.** A "?" beside the search icon opens a small panel under it (shadcn's Popover, on Base UI; no new package): one row per action, plain words at the left and the key at the right in Kbd, ⌘ on a Mac and Ctrl elsewhere, under three quiet labels: anywhere in Hone, in a note, Markdown as you type. It scrolls inside itself in a short window. ? pressed outside a field opens and closes it, as does "Keyboard shortcuts" in the command menu; Escape closes it and the cursor goes back to what had it. ? typed in a field, mid-composition or with a menu open stays the writer's. A screen with no hovering pointer (a phone) shows neither the icon nor the command.

**One list.** The keys live once: `src/components/command-menu/app-keys.ts` for the app's, `src/lib/editor/keys.ts` for a note's (the toolbar, the slash list, Cmd or Ctrl+Alt and a number, Tab, undo). The editor binds from them and the panel lists them. Undo and redo mirror CodeMirror's own history keys, which the editor still takes as they come.

**References (Mobbin).** Pitch (5991578e): a compact panel anchored to a "?", grouped, keys at the right; the model. Notion (49ebf525): one row per action in plain words. Confluence (7d6000fa): a Markdown group beside the keys.

**Rejected.** Notion's tabs and full dialog, and Mercury's and Obvious's wide multi-column dialogs with search: too much for a list of thirty keys.
