# Checks

Every check runs in three places: by hand, in a git hook, and in CI on every pull request and on `main`. All three run the same commands. A failing check refuses the commit, the push or the merge.

## The checks

| Check | What it refuses | Run it by hand |
|---|---|---|
| Secret scan | Secrets, keys, email addresses and paths from a personal machine | `pnpm scan` |
| Type-check | Any TypeScript error, in app code, tests or config | `pnpm typecheck` |
| Lint | Any ESLint error or warning | `pnpm lint` |
| Unit tests | A failing unit test | `pnpm test` |
| Coverage floor | Unit tests covering less than 85% of `src/` | `pnpm test:coverage` |
| Browser tests | A failing test against the production build | `pnpm test:e2e` |

`pnpm check` runs all six in order.

## When each one runs

| Where | Checks |
|---|---|
| On commit (`.githooks/pre-commit`) | Secret scan of what is staged, type-check, lint, unit tests |
| On push (`.githooks/pre-push`) | Coverage floor, browser tests |
| In CI (`.github/workflows/checks.yml`) | All six, on every pull request and every push to `main` |

## Set up

`pnpm install` turns the hooks on by pointing git at `.githooks/`. To confirm, run `git config core.hooksPath`. It prints `.githooks`.

Browser tests need Chromium once per machine: `pnpm exec playwright install chromium`.

## Secret scan

The scanner is secretlint. Its rules are in `.secretlintrc.json`: secretlint's recommended rules for known providers, plus Hone's own patterns.

It refuses:

- Provider secrets such as cloud, GitHub, Slack and AI keys.
- Private keys and JSON web tokens.
- Supabase secret keys.
- A quoted value of 16 or more characters assigned to a name such as `apiKey`, `secret`, `token` or `password`.
- A `NEXT_PUBLIC_` variable whose name says it holds a secret.
- Email addresses.
- Paths under a personal home folder on macOS, Linux or Windows.

It allows `@example.com`, `@example.org` and `@example.net` addresses, addresses that start with `you@`, git remote addresses, and `/home/runner`.

On commit it reads the staged content, so a secret that is staged and then deleted from the working copy is still refused. `pnpm scan` reads every file git knows about, as it is on disk.

A comment that switches secretlint off is refused too. To fix a false positive, add an entry to `allows` in `.secretlintrc.json`.

`scripts/scan-secrets.test.ts` tests every rule above. Add a case there when you add a pattern.

## Type-check

`next typegen` writes the route types, then `tsc --noEmit` checks every `.ts` and `.tsx` file outside `node_modules`.

## Lint

ESLint with the Next.js rules. Warnings fail. It skips build output, test output and `.claude/`.

## Unit tests and the coverage floor

Vitest, with tests beside the code they cover as `*.test.ts` or `*.test.tsx`.

The floor is 85% of lines, functions, branches and statements across `src/`. It is set in `vitest.config.mts`. Two things are not counted: test files, and `src/components/ui/`, which holds shadcn components as its CLI generated them.

## Browser tests

Playwright, with tests in `e2e/`, in Chromium. Each run builds the app and starts it on port 3100. If something is already using that port the run fails. Stop it and run again.

They talk to the development Supabase project named in `.env.example`, so the three variables there must be set: in `.env.local` or the shell on a machine, as repository secrets in CI. Tests make their accounts with the secret key and delete them when done. One test signs up through the page; it needs "Confirm email" off in the Supabase project.

After a failure, `pnpm exec playwright show-report` opens the report.

## What the hooks cannot see

- Type-check, lint and unit tests read the working copy. If a file is half staged, the hook checks the whole file. CI checks exactly what was pushed.
- A hook can be bypassed on one machine. CI cannot. Protect `main` so a pull request cannot merge while the `checks` job is failing.
