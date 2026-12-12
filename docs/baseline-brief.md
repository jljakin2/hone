# Baseline brief

The one piece of work that is not a card. Cards start after it. Paste this into a session in this repo, or tell the session to build what this file says.

Build Hone's baseline in this repo. Read AGENTS.md first.

Build:

1. A Next.js app (App Router, TypeScript, Tailwind) using pnpm. Keep the existing AGENTS.md, CLAUDE.md, README.md, LICENSE, docs/, .claude/ and .mcp.json exactly as they are. Merge into .gitignore, don't replace it.
2. shadcn/ui set up, with one of its components on a plain home page that shows the name Hone and one line saying what it is. No brand styling yet; the design direction is not decided.
3. Commands for type-check, lint, unit tests and browser tests, with one passing unit test and one passing browser test.
4. Git hooks. On commit: type-check, lint, unit tests, and a scan that refuses secrets, keys, email addresses and paths from a personal machine. On push: browser tests and a coverage floor of 85%.
5. A GitHub Actions workflow that runs the same checks on every pull request and on main.
6. A `.env.example` naming the Supabase variables the app will need. No Supabase project, sign-in or database yet.
7. `docs/checks.md`: what each check is and how to run it by hand.

Rules:

- Look up every library's current setup steps with Context7 before using it. Read the skill files AGENTS.md names before touching UI or tests.
- Prove it: run every check, load the home page in a browser, then show that a commit with a type error is refused and a commit with a fake key is refused. Undo both test commits.
- Do not commit, push, or create a GitHub repo. Do not edit AGENTS.md, docs/product.md or anything under .claude/.
- Report in fifteen lines or fewer: what exists, what you proved, what you could not do, and anything the owner must decide.

The GitHub repo already exists as the `origin` remote. After it reports, the owner commits, pushes, protects `main` so it refuses a merge while a check is failing, and connects Linear's GitHub integration so a pull request moves its card.
