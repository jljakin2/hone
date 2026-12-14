import { randomUUID } from "node:crypto";

import { test as base, expect, type Page } from "@playwright/test";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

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

export async function signInAs(client: SupabaseClient, account: Account) {
  const { error } = await client.auth.signInWithPassword({
    email: account.email,
    password: account.password,
  });
  if (error) throw error;
}

export async function signInThroughPage(page: Page, account: Pick<Account, "email" | "password">) {
  await page.goto("/sign-in");
  await page.getByLabel("Email").fill(account.email);
  await page.getByLabel("Password").fill(account.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL("/");
}

// A fresh, confirmed account, signed in on the page, deleted after the test.
export const test = base.extend<{ account: Account; signedIn: Account }>({
  account: async ({}, provide) => {
    const account = await createAccount();
    await provide(account);
    await deleteAccount(account.id);
  },
  signedIn: async ({ page, account }, provide) => {
    await signInThroughPage(page, account);
    await provide(account);
  },
});

// For tests about what a signed-in person sees, where who they are does not matter.
export const signedInTest = test.extend<{ autoSignIn: void }>({
  autoSignIn: [
    async ({ page, account }, provide) => {
      await signInThroughPage(page, account);
      await provide();
    },
    { auto: true },
  ],
});

export { expect };
