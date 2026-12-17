# 0020: Tests off the real database

Date: 2026-12-17.

## Chosen

- **34 tests, down from 134,** following the audit on issue #120 row by row. 19 drive the app: sign-up, one walk through each step, and every guard against lost words. 15 talk only to the database, in `e2e/rls.spec.ts`, with one pair of accounts seeded once. Every second-account and signed-out check from the six old row-level security files is kept, regrouped as R1 to R15. R11 also starts a piece from the writer's own two notes, the success path no test ran against Postgres before.
- **Moved down to unit tests,** where one was missing: the sign-in page's title, a long title in the delete dialog, an idea and a note told apart without colour, and Add held back while a tag is being unticked. The last needed `NotesUnderTags` exported from `gather.tsx`.
- **Guards so the suite does not creep back.** `e2e/support/suite-shape.test.ts` pins the spec files and their test count, refuses `createAccount(` outside the database and shared-browser files, and refuses the secret key or an admin client anywhere under `src/`.
- **A throwaway Supabase in CI.** `supabase/config.jsonc` and `supabase start` build Postgres, Auth, PostgREST and Storage from `supabase/migrations` inside the job; `supabase stop --no-backup` throws them away. The job reads no Supabase secrets. The CLI comes from `supabase/setup-cli`, pinned to a commit, at CLI 3.7.0.
- **Browser tests on pull requests only.** A push to `main` runs scan, types, lint and unit tests with coverage. Two workers, since the runner also hosts the stack.

## Rejected

- **The `supabase` npm package as a devDependency.** It downloads a binary in an install script, which pnpm may block, and adds to the lockfile for a tool only CI and the person running the tests need.
- **A second hosted Supabase project for tests.** AGENTS.md rules it out, and it would still cost disk.
- **Keeping the per-test `account` fixture.** Only the sign-up test needs a brand-new person, and it makes one through the page.
- **Refusing a non-local Supabase address in the test setup.** It would make "never the real project" enforced, not only written down, but it is outside this card. Filed as a finding.
