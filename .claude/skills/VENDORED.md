# Skills copied from other projects

Copied unchanged except where noted. Each folder carries its upstream licence. To update one, replace the folder from upstream at a newer commit, re-apply the removals, and change the row.

| Folder | Source | Commit | Copied | Licence | Removed |
|---|---|---|---|---|---|
| `supabase/` | github.com/supabase/agent-skills, `skills/supabase` | c9be0e9 | 2026-12-11 | MIT | Changelog; `references/skill-feedback.md`, its issue template and the link to it, which ask the agent to file issues on the upstream repo |
| `supabase-postgres-best-practices/` | github.com/supabase/agent-skills, `skills/supabase-postgres-best-practices` | c9be0e9 | 2026-12-11 | MIT | Changelog, contributor guide, rule template |
| `playwright-cli/` | github.com/microsoft/playwright-cli, `skills/playwright-cli` | 9d4d8e9 | 2026-12-11 | Apache-2.0 | Nothing |
| `shadcn/` | github.com/shadcn-ui/ui, `skills/shadcn` | c666d3c | 2026-12-11 | MIT | `evals/`, `agents/` |
| `better-accessibility/`, `better-colors/`, `better-interface/`, `better-layout/`, `better-typography/`, `better-ui/`, `better-writing/`, `break/`, `explain-interface/`, `interface-review/`, `variant/` | github.com/jakubkrehel/skills, `skills/` | release 1.6.3 | 2026-12-17 | MIT, in `LICENSE-interfaces` | Nothing |
| `animate/`, `animation-performance/`, `animation-vocabulary/`, `apple-design/`, `ask-emil/`, `ask-sonner/`, `break-ui/`, `choreograph/`, `emil-design-eng/`, `find-animation-opportunities/`, `fix-layout-shift/`, `gestures/`, `improve-animations/`, `learn-taste/`, `mobile-native/`, `pick-ui-library/`, `prototype/`, `remove-animations/`, `review-animations/` | github.com/emilkowalski/skills, `skills/` | f2a50de | 2026-12-17 | MIT, in `LICENSE-emil` | `animate-expo/` and `write-swift/`, which are for native apps |
| `screenshot-annotator/` | By Arjun Kai Bansal. Copied from the owner's own skills folder; the upstream repository and commit were not recorded | | 2026-12-13 | MIT | Nothing |

Written for Hone, with a credited source: `hone-deslop/` (Cursor's `/deslop`, as shared publicly).

Written for Hone: `hone-gm/`, `hone-review/`, `hone-grill/`.

The interface and motion skills were loaded as plugins until 2026-12-17. A cloud session does not load plugin marketplaces a repository declares, so they are copied here.
