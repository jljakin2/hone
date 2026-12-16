import {
  adminClient,
  deleteAccountByEmail,
  expect,
  newCredentials,
  signInThroughPage,
  test,
} from "./support/accounts";

// The only sign-up through the page. It needs Confirm email off in the
// Supabase project; the other tests make accounts with the secret key.
test.describe("making an account", () => {
  test.describe.configure({ retries: 0 });
  const credentials = newCredentials();

  test.afterEach(async () => {
    await deleteAccountByEmail(credentials.email);
  });

  test("a person can make an account, land in their workspace and sign out", async ({ page }) => {
    await page.goto("/sign-in");
    await page.getByRole("link", { name: "Create one" }).click();
    await expect(page).toHaveURL("/sign-up");

    await page.getByLabel("Email").fill(credentials.email);
    await page.getByLabel("Password").fill(credentials.password);
    await page.getByRole("button", { name: "Create account" }).click();

    await expect(page).toHaveURL("/");
    await expect(page.getByRole("heading", { level: 1, name: "Home" })).toBeVisible();
    await page.getByRole("button", { name: "My workspace, workspace menu" }).click();
    await expect(page.getByRole("menu")).toContainText(credentials.email);

    await page.getByRole("menuitem", { name: "Sign out" }).click();
    await expect(page).toHaveURL("/sign-in");
  });
});

test("a person can sign in and sign out", async ({ page, account }) => {
  await signInThroughPage(page, account);
  await expect(page.getByRole("heading", { level: 1, name: "Home" })).toBeVisible();

  await page.getByRole("button", { name: /workspace menu/ }).click();
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await expect(page).toHaveURL("/sign-in");

  await page.goto("/");
  await expect(page).toHaveURL("/sign-in");
});

test("signing in with a wrong password says so and stays on sign-in", async ({
  page,
  account,
}) => {
  await page.goto("/sign-in");
  await page.getByLabel("Email").fill(account.email);
  await page.getByLabel("Password").fill("not the password");
  await page.getByRole("button", { name: "Sign in" }).click();

  await expect(
    page.getByRole("alert").filter({ hasText: "That email and password don't match." }),
  ).toBeVisible();
  await expect(page.getByLabel("Email")).toHaveValue(account.email);
  await expect(page).toHaveURL("/sign-in");
});

// Signs in through the page rather than with the worker's shared account, so
// the workspace checked is the one the sign-up trigger made.
test("a new account gets one workspace with themselves as its only member", async ({
  page,
  account,
}) => {
  await signInThroughPage(page, account);
  await page.getByRole("button", { name: "My workspace, workspace menu" }).click();
  await page.getByRole("menuitem", { name: "Members" }).click();
  const members = page.getByRole("menu").filter({ hasText: "Owner" });
  await expect(members.getByRole("menuitem")).toHaveCount(1);
  await expect(members.getByRole("menuitem")).toContainText(account.email);

  const { data, error } = await adminClient()
    .from("workspaces")
    .select("workspace_members(user_id)")
    .eq("created_by", account.id);
  expect(error).toBeNull();
  expect(data).toEqual([{ workspace_members: [{ user_id: account.id }] }]);
});

for (const path of ["/", "/inbox"]) {
  test(`a signed-out visitor who opens ${path} is sent to sign-in`, async ({ page }) => {
    await page.goto(path);

    await expect(page).toHaveURL("/sign-in");
    await expect(page.getByRole("heading", { name: "Sign in to Hone" })).toBeVisible();
  });
}
