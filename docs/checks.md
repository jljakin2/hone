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
| Browser tests | A failing test against the production build, or a run with more sign-ins than the budget | `pnpm test:e2e` (the speed budgets run only in CI; see below) |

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

ESLint with the Next.js rules and Outtrue's recommended rules. Warnings fail. It skips build output, test output and `.claude/`.

### Outtrue

Outtrue checks the `.ts` and `.tsx` code for accessibility, layout and the design system. Among other things, it refuses:

- A hardcoded length or colour in a class, such as `mt-[16px]`, where the scale or a theme token belongs.
- A `className` that restyles a component from `src/components/ui` instead of placing it. Add a variant to the component, or style an element of your own.
- A raw `<button>`, `<input>`, `<label>`, `<kbd>` or `<hr>` where `src/components/ui` has one.
- An icon-only button with no label, a control with its focus outline removed and nothing in its place, and text whose contrast is too low in either theme.
- A physical side, such as `ml-4`, where a logical one, `ms-4`, works.
- A heading without `text-balance` and a short paragraph without `text-pretty`.
- A component importing from `src/app`, or importing Base UI directly instead of through `src/components/ui`.

The rules and what each one reports are in `node_modules/outtrue/README.md`; their options are in `OPTIONS.md` beside it. `scripts/outtrue-lint.test.ts` shows a bad component refused and the fixed one passing.

To turn a rule on or off, set it by ID in `eslint.config.mjs`, in the Outtrue block, as `"outtrue/<rule>": "error"` or `"off"`. A rule turned off gets a line below saying why. The presets are `recommended`, which is on, `strict`, `opinionated` and `all`; to change preset, change `outtrue.configs.recommended.rules` there.

Rules turned off:

| Rule | Where | Why |
|---|---|---|
| `index-in-sync` | Everywhere | It wants a component index file in `src/components/ui`. Hone keeps none. |
| `layout-only-classname` | `src/components/ui` | A component there styling another, such as the sidebar's sheet, is the design system itself. |
| `no-important` | `src/components/ui` | shadcn's sidebar and tooltip use `!` to win over Base UI's own positioning. Removing it means rewriting them. |
| `no-reach-in-selectors` | `src/components/ui` | shadcn's field and sidebar style the parts of the components they compose. That is the design system itself. |
| `no-raw-values` | `src/components/ui` | shadcn's components use lengths with no step on the scale, such as `text-[0.8rem]` and `rounded-[4px]`. The rule has no way to allow only those, so the ones with a step were fixed and the rule is off for this folder. |

A comment that switches a rule off is not used to get the lint green, and there is no baseline file.

## Unit tests and the coverage floor

Vitest, with tests beside the code they cover as `*.test.ts` or `*.test.tsx`. That includes the helpers in `e2e/support/`; the `*.spec.ts` files in `e2e/` are Playwright's.

The floor is 85% of lines, functions, branches and statements across `src/`. It is set in `vitest.config.mts`. Two things are not counted: test files, and `src/components/ui/`, which holds shadcn components as its CLI generated them.

## Browser tests

Playwright, with tests in `e2e/`, in Chromium. Each run builds the app and starts it on port 3100. If something is already using that port the run fails. Stop it and run again.

They talk to the development Supabase project named in `.env.example`, so the three variables there must be set: in `.env.local` or the shell on a machine, as repository secrets in CI. Tests make their accounts with the secret key and delete them when done. One test signs up through the page; it needs "Confirm email" off in the Supabase project.

### The sign-in budget

Supabase Auth limits password sign-ins by IP address: a burst of 30, then 150 every 5 minutes. A run that signs in more often has its last sign-ins refused, and their tests fail. So a run may sign in at most 20 times, set in `e2e/support/sign-in-budget.ts`.

- `signedIn` and `signedInTest` use one account per worker. It signs in once a run, and each test gets its session cookies. The session is saved on disk under the worker's index, so when a test fails and Playwright starts a new worker in its place, the new worker reuses it instead of signing in again. Before each test, the account's workspace is deleted and made again exactly as the sign-up trigger made it, so every test starts with an empty workspace. The run deletes these accounts when it ends.
- `account` is a fresh account per test that is not signed in. Tests about signing up, signing in and signing out use it with the real forms.
- `signInAs` gives an account a session from a sign-in link made with the secret key. The link is checked at `/auth/v1/verify`, which has a limit of its own (a burst of 30, then 360 an hour), not at `/auth/v1/token`, so it is not counted. Each account gets one session per worker and reuses it after that. Row-level security files run in order in one worker, so each of their accounts gets one.
- The config caps a run at 4 workers, so the count does not grow with the number of cores. Passing `--workers` overrides it.

The global setup, `e2e/support/global-setup.ts`, counts every password sign-in: those the helpers make, and every form the page posts to `/sign-in` or `/sign-up`. After the run it deletes the workers' accounts, prints the count and fails the run if it is over 20. A unit test refuses a spec that takes `test` from `@playwright/test` instead of `e2e/support/accounts.ts`, where the counting happens.

A full run signs in about 8 times: once for each of the 4 workers and 4 times through the forms. A new spec file adds none unless it posts a form. A failed test does not add any; a retried test that posts a form adds one each time it posts.

If a change pushes the count over, reuse a session rather than raising the budget.

After a failure, `pnpm exec playwright show-report` opens the report.

### Contrast and reading floors

`e2e/readability.spec.ts` visits every screen in the light and the dark theme, with the delete-note dialog and the tries box open, and fails on any text under these floors. Its message names the screen and the element.

- All text: WCAG AA, 4.5:1, or 3:1 for large text, checked by axe (`@axe-core/playwright`, rule `color-contrast`).
- Text read or written at length (a note's body, the write page, the tries box, a note's body beside the page): 7:1 (WCAG AAA), at least 16px (14px beside the page), line height at least 1.5, and 55 to 75 characters a line where it has a column of its own on a 1440px screen. On a 390px phone the same text is at least 16px and no screen scrolls sideways.

`e2e/support/contrast.ts` works the ratio out from the colours the browser paints; `contrast.test.ts` tests it against WCAG's own figures. A colour that fails is fixed in the tokens in `src/app/globals.css`, never by lowering a floor.

### Speed budgets

`e2e/speed.spec.ts` fails when anything the writer waits for gets slower than its budget. It runs in a Playwright project of its own, `speed`, after every other test and one test at a time, because timings taken while other tests load the server mean nothing. It runs only in CI (where `CI` is set), so every run is timed on the same kind of machine: on your own machine `pnpm test:e2e` and `pnpm check` skip it. Name it to run it there: `pnpm exec playwright test --project=speed --no-deps` runs it alone. Its tests get two minutes before they set their own time, because their setup (emptying the workspace, seeding it through Supabase and loading the first page) took over 30 s with other test runs loading the machine and Supabase. Every budget is in one place, `e2e/support/speed-budgets.ts`, per page and per action, with the number it was set from beside it. Each was set from what the production build measured, with headroom for a slower machine. Lower a budget when the app gets faster; never raise one to get green. If a budget is wrong, say so and stop.

What is timed, all in the page, from the click or key to the frame that shows the result (a `requestAnimationFrame` loop, as `e2e/inbox.spec.ts` does):

- **Navigation.** A click on each link in the sidebar, the step bar and the workspace menu, until the new page's address is current and its `<h1>` is on screen. Each link is timed five times and the median counts, so one slow frame from the machine does not fail the run. The tries go round every page in turn, so a few busy seconds on the machine land on one try of each page, not on every try of one. On a desktop (1440 wide) and on a phone (390 wide, the CPU slowed four times through the DevTools protocol). The note page's budget is commented out until the note page puts its frame on screen before its data.
- **First load.** What is guarded is that the frame comes with the first bytes, before anything the writer's session decides. That is checked in the HTML, where the machine's load cannot move it: the first piece the server sends for each page (read uncompressed, so a piece is one write of the server's) must carry the sidebar toggle and, inside `<main>`, the page's placeholder (`aria-busy="true"`) or its `<h1>`, and none of the writer's words. The time on screen is also taken, from the response's first byte (`responseStart`) to the frame, five loads of each page, the median counted, desktop and phone. It swings with the machine's load (a desktop's 15 to 42 ms read 61 to 72 with other test runs on the same four cores), so it is held only under a generous ceiling that catches the frame waiting on something new, such as a script, a font or a request. A placeholder (`data-slot="skeleton"`) that pulses fails the run. The time to the `<h1>` is noted in the report with no budget: it waits for the writer's session (decision 0017).
- **Navigation while a save is sent again.** On Gather and on Arrange, with every request other than a GET failing on its way, one change is made and left retrying past its first retry, then a click on Notecards in the sidebar and on a step in the step bar is timed as above, against the same desktop budgets. A save that is being sent again must never hold a click.
- **Actions.** Adding an idea, ticking a tag and adding a note in Gather, placing a card from Arrange's tray, and starting a piece, with every request other than a GET held back a second. The result has to be on screen, and no button in the page may be disabled while it waits on the server.
- **Keystrokes.** The 90th percentile of 60 keystrokes, each the longest event of one key press (keydown, input and keyup share an `interactionId`), from the browser's Event Timing (`PerformanceObserver`, type `event`), typed into the Write page with 2,100 words under one point, a new idea, and the notecards search, with the CPU slowed four times. Event Timing reports only events of 16 ms or more, so a key it does not report counts as 0. It rounds to 8 ms, so one frame at 60 Hz reads as 16 to 24. A percentile, not the single worst key, so one slow frame from the machine does not fail the run and a field that lags on most keys does.

Each run notes what it measured in the report, as annotations on each test (`pnpm exec playwright show-report`). Two more tests in the file have no budget: a signed-out request for any app page is sent to sign in with none of the writer's words in the page, and no page logs a hydration error or any console error at 390 or 1440 wide.

## What the hooks cannot see

- Type-check, lint and unit tests read the working copy. If a file is half staged, the hook checks the whole file. CI checks exactly what was pushed.
- A hook can be bypassed on one machine. CI cannot. Protect `main` so a pull request cannot merge while the `checks` job is failing.
