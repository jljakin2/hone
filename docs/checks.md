# Checks

Every check runs by hand and in CI on every pull request, except the macOS build, which runs only when a pull request changes what the Mac app is built from. Four of them also run in a git hook on every commit. On every push to `main`, CI runs those four. Nothing runs on push from a machine.

A check either blocks or reports. A blocking check that fails refuses the commit or the merge. A reporting check that fails leaves the run green with a warning naming it; the proof for what a card does is a separate agent using the running app (see `AGENTS.md`). The owner chose this on 19 December 2026: the browser suite was costing more in flaky runs than it caught.

## The checks

| Check | What it refuses, or reports | Run it by hand |
|---|---|---|
| Secret scan | Secrets, keys, email addresses and paths from a personal machine | `pnpm scan` |
| Type-check | Any TypeScript error, in app code, tests or config | `pnpm typecheck` |
| Lint | Any ESLint error or warning | `pnpm lint` |
| Unit tests | A failing unit test | `pnpm test` |
| Second-account and vault round-trip tests | A failing test in `e2e/rls.spec.ts`, `e2e/import.spec.ts` or `e2e/export.spec.ts` | `pnpm test:e2e:blocking`, with a throwaway Supabase running (see below). One worker: the import and export tests bring in the same vault |
| Browser and database tests (reports) | A failing test against the production build and a throwaway Supabase, or a run with more sign-ins than the budget | `pnpm test:e2e`, with a throwaway Supabase running (see below). The speed budgets run only in CI, or by name |
| Desktop shell test (reports) | The desktop window failing to open the production build, sign in, stay signed in after a relaunch, or keep outside links out of the window | `pnpm test:desktop`, with a throwaway Supabase running; on Linux, `xvfb-run -a pnpm test:desktop` |
| macOS build | A Mac app that does not package, carries no signature, or quits within 15 seconds of starting | CI only, on a Mac runner, when the app's inputs change (see The macOS build); `pnpm desktop:build` on a Mac packages it |

`pnpm check` runs the first five in order: the blocking ones a machine can run. `pnpm test:coverage` prints coverage; there is no floor.

## When each one runs

| Where | Checks |
|---|---|
| On commit (`.githooks/pre-commit`) | Secret scan of what is staged, type-check, lint, unit tests |
| On push | None |
| In CI (`.github/workflows/checks.yml`), on a pull request | All eight, the macOS build only when the app's inputs change. The full browser suite and the desktop shell test report and do not block. The browser, database and desktop shell tests run against a throwaway Supabase started inside the `checks` job. The macOS build runs in a job of its own, `desktop-mac`, and its app is attached to the run as `Hone-mac` |
| In CI, on a push to `main` | Secret scan, type-check, lint, unit tests. Not the browser, desktop shell or macOS checks: the commit that lands is the one that passed them on its pull request |

The browser tests and the desktop shell test run only in CI, or by hand. The test suite never uses the hosted Supabase project: in CI and on a machine it runs against a throwaway Supabase built from `supabase/migrations`.

## Set up

`pnpm install` turns the commit hook on by pointing git at `.githooks/`. To confirm, run `git config core.hooksPath`. It prints `.githooks`.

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

## Unit tests

Vitest, with tests beside the code they cover as `*.test.ts` or `*.test.tsx`. That includes the helpers in `e2e/support/`; the `*.spec.ts` files in `e2e/` are Playwright's.

`src/test/setup.ts` runs before every test file. It keeps a note's body, the inbox capture and the Write step's paragraphs on the textarea they start as, so tests of the pages around them type into a textarea. The editor's own tests in `src/components/editor/`, and `paragraph-editor.live.test.tsx`, load the real editor (decisions 0022 and 0023).

There is no coverage floor. New unit tests are written only for the three kinds `AGENTS.md` names, and an older test a change breaks is deleted unless it guards one of them. `pnpm test:coverage` still prints coverage; it does not count test files or `src/components/ui/`.

## Browser tests

Playwright, with tests in `e2e/`, in Chromium. Each run builds the app and starts it on port 3100. If something is already using that port the run fails. Stop it and run again.

### What the suite holds

41 tests: 24 that drive the app and 17 that talk only to the database. A browser test is kept only for what a unit test cannot show: real row-level security and Storage, words that must survive reloads, tabs and sign-outs, one walk through each step against the production build, and real paint timing. Everything else is a unit test beside its code.

- `e2e/rls.spec.ts` holds the 17 database tests, R1 to R17: what a second account and a signed-out visitor cannot read or change, and the database's own rules. It runs in order in one worker with one pair of accounts, seeded once with a row of every kind, and checks at the end that none of their rows or files are left.
- `e2e/shared-browser.spec.ts` holds the two tests with two writers on one browser. Its second writer is made once for the file.
- `e2e/speed.spec.ts` holds the 3 speed tests, S1 to S3, which run only in CI or by name (see Speed budgets below).
- Every other test uses the worker's signed-in account, and `e2e/auth.spec.ts` makes the one account that signs up through the page.

`e2e/support/suite-shape.test.ts` fails if a spec file is added, or a test added to one, without changing the count it pins; if any spec but those two makes an account of its own with `createAccount(`; or if anything under `src/` uses the secret key or an admin client. The app reads and writes only as the signed-in writer, so the database tests speak for it.

### The throwaway Supabase

`supabase/config.jsonc` describes it: Postgres, Auth, PostgREST and Storage, with "Confirm email" off and nothing else running. `supabase start` builds it from `supabase/migrations` alone, including the image bucket and the sign-up trigger, and `supabase stop --no-backup` throws it and its data away. It needs Docker and the Supabase CLI.

In CI, `supabase/setup-cli` installs the CLI at a pinned version. The job starts the stack, reads its address and keys from `supabase status -o env` into the three variables in `.env.example`, runs the tests and stops the stack, whatever happened. The job reads no Supabase secrets.

On a machine:

```sh
supabase start --exclude imgproxy,mailpit,studio,edge-runtime,logflare,vector,supavisor,realtime,postgres-meta
eval "$(supabase status -o env \
  --override-name api.url=NEXT_PUBLIC_SUPABASE_URL \
  --override-name auth.publishable_key=NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY \
  --override-name auth.secret_key=SUPABASE_SECRET_KEY \
  | grep -E '^(NEXT_PUBLIC_SUPABASE_URL|NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY|SUPABASE_SECRET_KEY)=' | sed 's/^/export /')"
pnpm test:e2e
supabase stop --no-backup
```

Variables set in the shell win over `.env.local`, for the tests and for the build. Check `echo $NEXT_PUBLIC_SUPABASE_URL` prints a `127.0.0.1` address before you run: with `.env.local` alone the tests would reach the hosted project.

Tests make their accounts with the local secret key and delete them when done.

### The sign-in budget

Supabase Auth limits password sign-ins by IP address: a burst of 30, then 150 every 5 minutes. The throwaway Supabase keeps the same limits, so the tests see what the hosted project would do. A run that signs in more often has its last sign-ins refused, and their tests fail. So a run may sign in at most 20 times, set in `e2e/support/sign-in-budget.ts`.

- `signedIn` and `signedInTest` use one account per worker. It signs in once a run, and each test gets its session cookies. The session is saved on disk under the worker's index, so when a test fails and Playwright starts a new worker in its place, the new worker reuses it instead of signing in again. Before each test, the account's workspace is deleted and made again exactly as the sign-up trigger made it, so every test starts with an empty workspace. The run deletes these accounts when it ends.
- `signInAs` gives an account a session from a sign-in link made with the secret key. The link is checked at `/auth/v1/verify`, which has a limit of its own (a burst of 30, then 360 an hour), not at `/auth/v1/token`, so it is not counted. Each account gets one session per worker and reuses it after that. The database file runs in order in one worker, so each of its two accounts gets one.
- The config caps a run at 2 workers, so the count does not grow with the number of cores, and the machine has room for the Supabase it also runs. Passing `--workers` overrides it.

The global setup, `e2e/support/global-setup.ts`, counts every password sign-in: those the helpers make, and every form the page posts to `/sign-in` or `/sign-up`. After the run it deletes the workers' accounts, prints the count and fails the run if it is over 20. A unit test refuses a spec that takes `test` from `@playwright/test` instead of `e2e/support/accounts.ts`, where the counting happens.

A full run signs in 5 times: once for each of the 2 workers and 3 times through the forms, all in the sign-up test. A new spec file adds none unless it posts a form. A failed test does not add any; a retried test that posts a form adds one each time it posts.

If a change pushes the count over, reuse a session rather than raising the budget.

After a failure, `pnpm exec playwright show-report` opens the report.

### Contrast and reading floors

`e2e/readability.spec.ts` visits every screen in the light and the dark theme, on a laptop and a phone, with the delete-note dialog and the tries box open, and fails on any text under these floors. It also checks that every page paints in the stored theme from its first frame, and loads every page at 390 and 1440 wide and fails on any hydration error or other console error. Its message names the screen and the element.

- All text: WCAG AA, 4.5:1, or 3:1 for large text, checked by axe (`@axe-core/playwright`, rule `color-contrast`).
- Text read or written at length (a note's body, the write page, the tries box, a note's body beside the page): 7:1 (WCAG AAA), at least 16px (14px beside the page), line height at least 1.5, and 55 to 75 characters a line where it has a column of its own on a 1440px screen. On a 390px phone the same text is at least 16px and no screen scrolls sideways.

`e2e/support/contrast.ts` works the ratio out from the colours the browser paints; `contrast.test.ts` tests it against WCAG's own figures. A colour that fails is fixed in the tokens in `src/app/globals.css`, never by lowering a floor.

### Speed budgets

`e2e/speed.spec.ts` fails when anything the writer waits for gets slower than its budget. Its three tests show what only a browser can: S1 real paint timing of every click and page load, S2 a click while a save is being sent again over a real failing request, S3 actions and keystrokes timed by the browser. Whether a change shows before the server answers, that no button is disabled meanwhile, and that the retrying message stays until every queued save has landed, are unit tests beside the code.

The file runs in a Playwright project of its own, `speed`, after every other test, in one worker, because timings taken while other tests load the server mean nothing. It runs against the same throwaway Supabase as the rest. It runs only in CI (where `CI` is set), on a pull request, so every run is timed on the same kind of machine: on your own machine `pnpm test:e2e` and `pnpm check` skip it. Name it to run it there, with a throwaway Supabase running: `pnpm exec playwright test --project=speed --no-deps` runs it alone. Like every test it gets one retry in CI and none on a machine. Each test sets its own time, because five tries of every page on a slowed phone take minutes. Every budget is in one place, `e2e/support/speed-budgets.ts`, per page and per action, with the number it was set from beside it. Each was set from what the production build measured, with headroom for a slower machine. Lower a budget when the app gets faster; never raise one to get green. If a budget is wrong, say so and stop.

What is timed, all in the page, from the click or key to the frame that shows the result (a `requestAnimationFrame` loop, as `e2e/inbox.spec.ts` does):

- **Navigation.** A click on each link in the sidebar, the step bar and the workspace menu, until the new page's address is current and its `<h1>` is on screen. Each link is timed five times and the median counts, so one slow frame from the machine does not fail the run. The tries go round every page in turn, so a few busy seconds on the machine land on one try of each page, not on every try of one. On a desktop (1440 wide) and on a phone (390 wide, the CPU slowed four times through the DevTools protocol). The note page's budget is commented out until the note page puts its frame on screen before its data.
- **First load.** What is guarded is that the frame comes with the first bytes, before anything the writer's session decides. That is checked in the HTML, where the machine's load cannot move it: the first piece the server sends for each page (read uncompressed, so a piece is one write of the server's) must carry the sidebar toggle and, inside `<main>`, the page's placeholder (`aria-busy="true"`) or its `<h1>`, and none of the writer's words. The time on screen is also taken, from the response's first byte (`responseStart`) to the frame, five loads of each page, the median counted, desktop and phone. It swings with the machine's load (a desktop's 15 to 42 ms read 61 to 72 with other test runs on the same four cores), so it is held only under a generous ceiling that catches the frame waiting on something new, such as a script, a font or a request. A placeholder (`data-slot="skeleton"`) that pulses fails the run. The time to the `<h1>` is noted in the report with no budget: it waits for the writer's session (decision 0017).
- **Navigation while a save is sent again.** On Gather and on Arrange, with every request other than a GET failing on its way, one change is made and left retrying past its first retry, then a click on Notecards in the sidebar and on a step in the step bar is timed as above, against the same desktop budgets. A save that is being sent again must never hold a click. Then, with changes retrying on each, the network comes back: every change must land and "Not saved yet. Retrying." must then be gone.
- **Actions.** Adding an idea, ticking a tag and adding a note in Gather, placing a card from Arrange's tray, and starting a piece, with every request other than a GET held back a second. The result has to be on screen, and no button in the page may be disabled while it waits on the server.
- **Keystrokes.** The 90th percentile of 60 keystrokes, each the longest event of one key press (keydown, input and keyup share an `interactionId`), from the browser's Event Timing (`PerformanceObserver`, type `event`), typed into the Write page with 2,100 words under one point, a new idea, and the notecards search, with the CPU slowed four times. Event Timing reports only events of 16 ms or more, so a key it does not report counts as 0. It rounds to 8 ms, so one frame at 60 Hz reads as 16 to 24. A percentile, not the single worst key, so one slow frame from the machine does not fail the run and a field that lags on most keys does.

Each run notes what it measured in the report, as annotations on each test (`pnpm exec playwright show-report`). That a signed-out request for any app page is sent to sign in, or at the home address shown the landing page, before anything renders is a unit test of the proxy, `src/lib/supabase/proxy.test.ts`.

## The desktop shell

`desktop/` holds the Electron shell: the web app in a native Mac window. The packaged app always opens production. `desktop/src/shell.ts` holds its decisions, unit-tested beside it: which address it opens, and which links stay in the window, go to the system browser or go nowhere.

### The desktop shell test

`desktop/e2e/signed-in.spec.ts` is one Electron test with its own config, `desktop/playwright.config.ts`, so it is not counted in the 34 browser tests. It builds the app, starts it on port 3101 and opens the shell at it, unpackaged, with `HONE_DESKTOP_URL` and a user-data folder of its own. It signs in through the form once, checks that outside links leave the window, quits, opens the shell again on the same folder and finds the writer still signed in with their note. It makes its account with the local secret key and deletes it at the end, whatever happened.

The config refuses to start unless `NEXT_PUBLIC_SUPABASE_URL` is an `http://127.0.0.1` or `http://localhost` address, so it cannot reach the hosted project. It runs after the browser tests, against the same throwaway Supabase. Electron needs a display: on Linux, and in CI, run it under `xvfb-run -a`. It has no retries: a retry would sign in through the form again.

### The macOS build

The `desktop-mac` job runs on a Mac runner only on a pull request that changes what the app is built from: anything under `desktop/`, `package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `.npmrc`, `.nvmrc` or `.github/workflows/checks.yml`. The `mac-changes` job, on Linux, reads the changed files and skips `desktop-mac` otherwise, so that run attaches no `Hone-mac`. `src/` is not on the list: the packaged app holds none of it and opens production. When the build starts to read another file, add it to the list in `mac-changes`.

`pnpm desktop:build` compiles the shell and packages it with electron-builder, from `desktop/electron-builder.yml`, as one universal zip for Apple Silicon and Intel. The app is signed ad hoc, with no Apple identity and no secrets: Apple Silicon will not start an app with no signature at all. The job checks the signature, starts the app and fails if it quits within 15 seconds, then attaches the zip to the run as `Hone-mac`.

## What the hooks cannot see

- Type-check, lint and unit tests read the working copy. If a file is half staged, the hook checks the whole file. CI checks exactly what was pushed.
- A hook can be bypassed on one machine. CI cannot. Protect `main` so a pull request cannot merge while the `checks` job is failing.
- The `checks` job stays green when only a reporting test fails. Look for the warning on the run.
