# 0001: Standalone app on Next.js and Supabase

Date: 2026-12-10. Decided by the owner.

## Chosen

A standalone app. Next.js, Supabase and shadcn/ui on the web first; Electron for the desktop version soon after. The app's database is the source of truth, and a notes vault is imported once by upload.

## Rejected

- **A plugin for an existing notes tool.** The owner wants a product that stands alone, and the plugin platform's developer docs describe no automated way to test a plugin, which agents building this need.
- **Tauri for desktop.** It needs the app exported as static files, which rules out the server features a Next.js and Supabase app relies on.
- **The vault folder as the source of truth.** It would tie version one to the desktop and to one file layout.

## Consequences

- Every note and piece carries a workspace from the first migration.
- The desktop version later adds a live link to a folder; it does not replace the database.
