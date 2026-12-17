# 0021: Desktop shell

Date: 2026-12-17.

## Chosen

- **Electron, loading production.** The packaged app opens https://hone-eta.vercel.app in one window with the standard Mac frame and title bar. It is the same web app, the same account and the same data. Electron's default menu gives quit, copy and paste, so the shell adds none.
- **Sign-in stays the web app's.** The writer signs in with the existing form. The session lives in the app's cookies, which Supabase sets for 400 days, and Electron's default session keeps them on disk, so a relaunch is still signed in. No auth code changed.
- **Safe defaults spelled out.** Context isolation and the sandbox on, Node off, no preload script. The window keeps to the app's own origin, for links and server redirects alike, compared as a parsed origin, not a string prefix. Other http and https links open in the system browser; every other scheme goes nowhere. No second Electron window is ever made.
- **Decisions apart from Electron.** `desktop/src/shell.ts` holds which address opens and where a link goes, unit-tested. Unpackaged, `HONE_DESKTOP_URL` may point the shell at a local http server and nothing else; packaged, it is ignored.
- **One Electron test, kept out of `e2e/`.** `desktop/e2e/signed-in.spec.ts` runs with its own config so the 34-test pin is untouched. It signs in once, checks outside links leave, relaunches on the same user-data folder and finds the writer signed in with a note made outside the window. Its config refuses any Supabase but one on 127.0.0.1 or localhost. It runs in the `checks` job under xvfb, against the throwaway Supabase already started there, and it joins `pnpm check`.
- **electron-builder, ad hoc, universal.** One config file, a universal zip, and an ad-hoc signature with the hardened runtime and two entitlements (JIT, and loading Electron's own frameworks, which carry Apple's Team ID). The app holds only `desktop/`, about 5 KB of code beside Electron itself. A `desktop-mac` job packages it on every pull request, checks the signature, starts it for 15 seconds and attaches the zip to the run.
- **Exact versions.** `electron` 45.8.1 and `electron-builder` 26.18.0, both dev dependencies of the root.

## Rejected

- **Electron Forge.** The same result needs several makers and plugins; electron-builder does universal and ad-hoc signing from one file.
- **No signature at all.** Apple Silicon will not run an arm64 app with no signature, and electron-builder's own docs warn an unsigned app with the hardened runtime may not start.
- **Turning the hardened runtime off** to make ad-hoc signing simpler. Two entitlements keep it on.
- **The Electron test in `e2e/`.** It would change the suite's pinned shape and its sign-in budget, which belong to another card's files.
- **Waiting on Playwright for the cancelled navigation.** Playwright keeps waiting on a navigation the shell refused, so the test asks Electron for the window's address instead.
- **Auto-update, an offline cache, a live folder, a tray or menu extras.** Out of this card. `publish: null` keeps electron-builder from writing an update feed into the app, and a unit test refuses updater, file-system and service-worker code in the shell.
