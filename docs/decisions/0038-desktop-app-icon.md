# 0038: Desktop app icon

Date: 2026-12-21.

## Chosen

- **The light app icon, from `docs/brand/logo/hone-app-icon.svg`.** The "h" on its highlighter pass, on a white tile.
- **Two PNGs in `desktop/build/`.** `icon.png` is the Mac one: 1024 px canvas, an 824 px tile with a 100 px margin and a soft shadow, as in Apple's macOS icon template (from memory of the template; Context7 had no page on it). The corner is a superellipse (n = 5), close to Apple's continuous corner, not a plain rounded rectangle. `icon-flat.png` is 512 px with a 16 px margin and no shadow, for Windows and Linux, which draw the tile nearly to the edge.
- **electron-builder makes the `.icns` and `.ico` from the PNGs** (`mac.icon`, `win.icon`, `linux.icon`; `directories.buildResources` is `desktop/build`). Its docs give 512 px as the minimum for Mac and 256 px for Windows and Linux. No new dependency.
- **Run from source, the Dock icon is set in code** (`app.dock.setIcon`), only on a Mac and only unpackaged; a packaged Mac app takes it from its bundle. Windows and Linux windows get the flat PNG, which is the one file shipped inside the app. The About panel names the app Hone with the same icon.
- **The PNGs were rendered once from the SVG with Playwright.** The repo keeps no icon script, so none was added.

## Rejected

- **The dark and tinted variants.** They are being redrawn in another card.
- **One icon for every platform.** The Mac margin would leave a small icon on Windows and Linux.
- **A tray or menu-bar icon.** The shell has none.
