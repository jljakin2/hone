# 0054: A phone pass across the whole product

Date: 2026-12-26. The card: walk every route at 390, 360 and 430 by touch, light and dark, write down what is wrong, fix it, and change nothing on a computer. References from Mobbin, searched by the coordinating session: Obsidian's iOS editor, the Apple Notes and Raycast Notes lists, the Apple Notes editor, Matter and Medium's editors. Photos in `docs/photos/phone-pass/`.

- **A dock at the foot** (`app-frame/phone-dock.tsx`): a Search pill and one round compose button, as in the Apple Notes and Raycast Notes lists, since both were two taps away in the sidebar. The page fades out behind it; it steps away while the writer types and while the graph's card is up. Canvases (graph, Arrange) run under it and lift their own controls.
- **The sidebar is the shared drawer** (`ui/drawer.tsx`) from the left: it follows the finger and closes past half its width. Its rows are 44px in 16px type on a phone.
- **An open note's bar is the way back, the save mark, details and the menu** (Obsidian's bar, Apple Notes' restraint). The title is the page's first line, so the bar no longer says half of it ("Atten… the details"). A phone's save status is a mark on every page, with a row under the bar for what has to be read, as the essay bar already did.
- **One sheet.** A drawer opened from another takes its place: no edge of the first shows, the page is dimmed once. The graph's card got the handle and a drag that follows the finger (past 40% or faster than 0.5px/ms dismisses).
- **Safe areas are real now:** `viewport-fit=cover`, and `--safe-top/bottom/start/end` in the bar, the frame, the drawer, the dock, the toasts and the canvases' controls. `--foot-room` (dock plus keyboard) lifts toasts, so Undo is above both.
- **Touch baseline** in `globals.css`: no tap flash, no text inflation, `touch-action: manipulation` and no selection or callout on controls under a coarse pointer, no pull-to-refresh behind an open sheet. A `thumb` utility gives a small control a 44px target without moving anything.
- **Not taken:** Evernote's five tabs and floating button, Craft's tab bar (the drawer already holds the places), Wispr Flow's cards (they waste the width).
- **Rejected:** a tab bar; hiding the Inbox bar's "+" (it is that page's action); a theme-color meta (the theme is a class, the browser reads the page's own colour); a new dependency.
- **Left:** the graph's Layers is still a popover on a phone; a source's quiet line clips its date at 360; flick-to-dismiss, the keyboard and the notch were shown with a stand-in, not on a phone. The owner's phone is the real test.
- **Computer unchanged:** every route at 1440 and 2000 compared pixel by pixel before and after.
