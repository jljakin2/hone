import { randomUUID } from "node:crypto";

import { test as base, expect, type Page, type Request } from "@playwright/test";
import { createServerClient } from "@supabase/ssr";
import { createClient, type Session, type SupabaseClient } from "@supabase/supabase-js";

import { removeImageFiles } from "./images";
import { recordSignIn } from "./sign-in-budget";
import { savedForWorker } from "./worker-sessions";

function env(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set. See .env.example.`);
  return value;
}

export const supabaseUrl = () => env("NEXT_PUBLIC_SUPABASE_URL");
export const publishableKey = () => env("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY");

const noSession = { auth: { persistSession: false, autoRefreshToken: false } };

// Server-side only: the secret key bypasses row-level security.
export function adminClient(): SupabaseClient {
  return createClient(supabaseUrl(), env("SUPABASE_SECRET_KEY"), noSession);
}

export function anonClient(): SupabaseClient {
  return createClient(supabaseUrl(), publishableKey(), noSession);
}

export type Account = { id: string; email: string; password: string };

export function newCredentials(): Omit<Account, "id"> {
  return {
    email: `hone-e2e-${randomUUID()}@example.com`,
    password: randomUUID(),
  };
}

// Made with the secret key so no confirmation email is sent.
export async function createAccount(): Promise<Account> {
  const credentials = newCredentials();
  const { data, error } = await adminClient().auth.admin.createUser({
    ...credentials,
    email_confirm: true,
  });
  if (error) throw error;
  return { id: data.user.id, ...credentials };
}

// Deleting the user removes its workspace and membership by cascade.
export async function deleteAccount(id: string) {
  const { error } = await adminClient().auth.admin.deleteUser(id);
  if (error) throw error;
}

export async function deleteAccountByEmail(email: string) {
  const admin = adminClient();
  for (let page = 1; ; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw error;
    const user = data.users.find((u) => u.email === email);
    if (user) return deleteAccount(user.id);
    if (data.users.length < 1000) return;
  }
}

// Each account gets a session once per worker, from a sign-in link made with
// the secret key; later calls reuse it. The link is checked at /auth/v1/verify,
// not the sign-in endpoint the budget guards. See docs/checks.md.
const sessions = new Map<string, Pick<Session, "access_token" | "refresh_token">>();

export async function signInAs(client: SupabaseClient, account: Account) {
  const saved = sessions.get(account.id);
  if (saved) {
    const { data, error } = await client.auth.setSession(saved);
    if (error) throw error;
    if (data.session) sessions.set(account.id, data.session);
    return;
  }
  const link = await adminClient().auth.admin.generateLink({ type: "magiclink", email: account.email });
  if (link.error) throw link.error;
  const { data, error } = await client.auth.verifyOtp({
    type: "magiclink",
    token_hash: link.data.properties.hashed_token,
  });
  if (error) throw error;
  if (!data.session) throw new Error(`No session for ${account.email}.`);
  sessions.set(account.id, data.session);
}

type SessionCookie = { name: string; value: string };

// The cookies the app sets when this account signs in, made by the same
// library the app uses, so a test can start signed in without the form.
async function sessionCookiesOf(account: Account): Promise<SessionCookie[]> {
  const jar = new Map<string, string>();
  const client = createServerClient(supabaseUrl(), publishableKey(), {
    cookies: {
      getAll: () => [...jar].map(([name, value]) => ({ name, value })),
      setAll: (cookies) => {
        for (const { name, value } of cookies) {
          if (value) jar.set(name, value);
          else jar.delete(name);
        }
      },
    },
  });
  recordSignIn("password");
  const { error } = await client.auth.signInWithPassword({
    email: account.email,
    password: account.password,
  });
  if (error) throw error;
  return [...jar].map(([name, value]) => ({ name, value }));
}

type Row = Record<string, unknown>;
type Workspace = { row: Row; members: Row[] };

function without(row: Row, keys: string[]): Row {
  return Object.fromEntries(Object.entries(row).filter(([key]) => !keys.includes(key)));
}

// Everything about the workspace except the ids and times the database makes anew.
async function workspaceOf(accountId: string): Promise<Workspace> {
  const { data, error } = await adminClient()
    .from("workspaces")
    .select("*, workspace_members(*)")
    .eq("created_by", accountId)
    .single();
  if (error) throw error;
  return {
    row: without(data, ["id", "created_at", "workspace_members"]),
    members: (data.workspace_members as Row[]).map((m) => without(m, ["workspace_id", "created_at"])),
  };
}

// Deleting the workspace removes every row that belongs to it, whatever the
// table, and then its image files. In that order: once its notes are gone no
// file can land in it, so one an earlier test's upload brought in late is
// taken too. It is then made again exactly as the sign-up trigger made it.
async function emptyWorkspace(accountId: string, made: Workspace) {
  const admin = adminClient();
  const old = await admin.from("workspaces").select("id").eq("created_by", accountId);
  if (old.error) throw old.error;
  const removed = await admin.from("workspaces").delete().eq("created_by", accountId);
  if (removed.error) throw removed.error;
  await removeImageFiles(old.data.map((row) => row.id));
  const { data, error } = await admin.from("workspaces").insert(made.row).select("id").single();
  if (error) throw error;
  const members = await admin
    .from("workspace_members")
    .insert(made.members.map((member) => ({ ...member, workspace_id: data.id })));
  if (members.error) throw members.error;
  expect(await workspaceOf(accountId), "the emptied workspace matches the trigger's").toEqual(made);
}

/**
 * Cookies that sign a fresh account in on a page, from a sign-in link made
 * with the secret key, so it does not count against the sign-in budget (see
 * docs/checks.md). For tests that need a second writer on one browser.
 */
export async function linkCookiesOf(account: Account, baseURL: string) {
  const jar = new Map<string, string>();
  const client = createServerClient(supabaseUrl(), publishableKey(), {
    cookies: {
      getAll: () => [...jar].map(([name, value]) => ({ name, value })),
      setAll: (cookies) => {
        for (const { name, value } of cookies) {
          if (value) jar.set(name, value);
          else jar.delete(name);
        }
      },
    },
  });
  const link = await adminClient().auth.admin.generateLink({ type: "magiclink", email: account.email });
  if (link.error) throw link.error;
  const { error } = await client.auth.verifyOtp({ type: "magiclink", token_hash: link.data.properties.hashed_token });
  if (error) throw error;
  return [...jar].map(([name, value]) => ({ name, value, url: baseURL }));
}

export async function signInThroughPage(page: Page, account: Pick<Account, "email" | "password">) {
  await page.goto("/sign-in");
  await page.getByLabel("Email").fill(account.email);
  await page.getByLabel("Password").fill(account.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL("/");
}

export type WorkerAccount = { account: Account; workspace: Workspace; cookies: SessionCookie[] };

export const test = base.extend<
  { account: Account; signedIn: Account; countFormSignIns: void },
  { workerAccount: WorkerAccount }
>({
  // Sign-ins through the app's forms happen on its server, out of the tests'
  // sight, so they are counted as the page posts them.
  countFormSignIns: [
    async ({ context }, provide) => {
      context.on("request", (request) => {
        if (request.method() !== "POST") return;
        const { pathname } = new URL(request.url());
        if (pathname === "/sign-in") recordSignIn("sign-in form");
        if (pathname === "/sign-up") recordSignIn("sign-up form");
      });
      await provide();
    },
    { auto: true },
  ],
  // A fresh, confirmed account, not signed in, deleted after the test.
  account: async ({}, provide) => {
    const account = await createAccount();
    await provide(account);
    // Its workspace goes with it, and then any image files under it.
    const workspaces = await adminClient().from("workspaces").select("id").eq("created_by", account.id);
    if (workspaces.error) throw workspaces.error;
    await deleteAccount(account.id);
    await removeImageFiles(workspaces.data.map((row) => row.id));
  },
  // One account per worker index, signed in once a run and saved, so a worker
  // that restarts after a failed test reuses it. The run deletes it at the end.
  workerAccount: [
    async ({}, provide, workerInfo) => {
      const saved = await savedForWorker<WorkerAccount>(workerInfo.parallelIndex, async () => {
        const account = await createAccount();
        try {
          return { account, workspace: await workspaceOf(account.id), cookies: await sessionCookiesOf(account) };
        } catch (error) {
          await deleteAccount(account.id);
          throw error;
        }
      });
      await provide(saved);
    },
    { scope: "worker" },
  ],
  // Signed in on the page, with an empty workspace of its own.
  signedIn: async ({ page, baseURL, workerAccount }, provide) => {
    const { account, workspace, cookies } = workerAccount;
    await emptyWorkspace(account.id, workspace);
    await page.context().addCookies(cookies.map((cookie) => ({ ...cookie, url: baseURL })));
    // Uploads this test's page started are let finish before the next test
    // empties the workspace, so none lands after it.
    const uploads = new Set<Request>();
    const isUpload = (request: Request) =>
      request.method() !== "GET" && request.url().includes("/storage/v1/object/");
    page.on("request", (request) => {
      if (isUpload(request)) uploads.add(request);
    });
    const done = (request: Request) => uploads.delete(request);
    page.on("requestfinished", done);
    page.on("requestfailed", done);
    await page.goto("/");
    await expect(page).toHaveURL("/");
    await provide(account);
    await expect.poll(() => uploads.size, { timeout: 15_000 }).toBe(0);
  },
});

// For tests about what a signed-in person sees, where who they are does not matter.
export const signedInTest = test.extend<{ autoSignIn: void }>({
  autoSignIn: [
    async ({ signedIn }, provide) => {
      void signedIn;
      await provide();
    },
    { auto: true },
  ],
});

export { expect };
