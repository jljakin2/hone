# 0003: Sign in and a workspace

Date: 2026-12-14. Card 3.

## Chosen

- **Email and password**, the owner's choice. No magic link, no OAuth.
- **Confirm email off.** Supabase's built-in mailer only sends to the project's own team, so with confirmation on nobody else could sign up. Sign-up goes straight into the workspace. The app still handles confirmation if it is turned on later: sign-up then shows "Check your email", and `/auth/confirm` accepts the code or token hash and opens the workspace on the deploy the person came from.
- **One workspace per account, made by the database.** A trigger on `auth.users` creates the workspace and an `owner` membership the moment an account exists, so there is never an account without one. It is a `SECURITY DEFINER` function in a private schema the API does not expose, and it only writes rows for the account being created.
- **Read-only through the API.** `workspaces` and `workspace_members` have row-level security on and one SELECT policy each: a member reads their own membership and the workspaces it points at. There are no insert, update or delete grants for signed-in people, and no grants at all for signed-out visitors. Renaming and inviting come with the cards that need them.
- **Every page is an app page** except `/sign-in`, `/sign-up` and `/auth/*`. `src/proxy.ts` (Next 16's name for middleware) refreshes the session with `getClaims()` and sends signed-out visitors to sign-in. The workspace component checks again on the server.
- **The sign-in screen follows Linear's login.** One quiet centred column, a plain heading and nothing that isn't needed. The labelled email and password fields with one full-width button come from n8n and TheyDo. Front's "Don't have an account?" line under the button became "No account? Create one". Rejected from the same search: a card on a coloured background (beehiiv, Coda), social buttons, and a show-password toggle.
- **The home page is a stand-in.** It shows the workspace name, its members and Sign out, and keeps the link to the shell options. The real frame waits on the owner's choice between the two shells in 0002.

## Rejected

- **A profile table.** Not needed until profile settings, which are out of this card.
- **Keeping confirm email on.** It needs a custom mail server before anyone outside the team can sign up. Revisit before real users arrive.
- **Random UUIDv7 keys.** Postgres 17 has no built-in v7. These tables stay small (one row per account), so `gen_random_uuid()` is fine.
