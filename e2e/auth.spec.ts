import { adminClient, accountIdByEmail, deleteAccountByEmail, expect, newCredentials, test } from "./support/accounts";

// The only sign-up through the page, and the only test that makes an account
// of its own. It needs Confirm email off, as supabase/config.jsonc sets it.
test.describe("making an account", () => {
  test.describe.configure({ retries: 0 });
  const credentials = newCredentials();

  test.afterEach(async () => {
    await deleteAccountByEmail(credentials.email);
  });

  test("A1 a person makes an account, lands in their own workspace, signs out and signs back in", async ({ page }) => {
    await page.goto("/sign-in");
    await page.getByRole("link", { name: "Create one" }).click();
    await expect(page).toHaveURL("/sign-up");
    await page.getByLabel("Email").fill(credentials.email);
    await page.getByLabel("Password").fill(credentials.password);
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page).toHaveURL("/");
    await expect(page.getByRole("heading", { level: 1, name: "Home" })).toBeVisible();

    // The sign-up trigger made one workspace with them as its only member.
    await page.getByRole("button", { name: "My workspace, workspace menu" }).click();
    await expect(page.getByRole("menu")).toContainText(credentials.email);
    await page.getByRole("menuitem", { name: "Members" }).click();
    const members = page.getByRole("menu").filter({ hasText: "Owner" });
    await expect(members.getByRole("menuitem")).toHaveCount(1);
    await expect(members.getByRole("menuitem")).toContainText(credentials.email);
    const id = await accountIdByEmail(credentials.email);
    const { data, error } = await adminClient().from("workspaces").select("workspace_members(user_id)").eq("created_by", id);
    expect(error).toBeNull();
    expect(data).toEqual([{ workspace_members: [{ user_id: id }] }]);
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");

    await page.getByRole("button", { name: /workspace menu/ }).click();
    await page.getByRole("menuitem", { name: "Sign out" }).click();
    await expect(page).toHaveURL("/sign-in");

    // Signed out, the home address is the landing page, and every app page sends them to sign-in.
    await page.goto("/");
    await expect(page).toHaveURL("/");
    await expect(page.getByRole("heading", { level: 1, name: "Do your own thinking." })).toBeVisible();
    await expect(page.getByRole("link", { name: "Join the rebellion" }).first()).toHaveAttribute("href", "/sign-up");
    await page.goto("/inbox");
    await expect(page).toHaveURL("/sign-in");
    await expect(page.getByRole("heading", { name: "Sign in to Hone" })).toBeVisible();

    // A wrong password says so and stays on sign-in.
    await page.getByLabel("Email").fill(credentials.email);
    await page.getByLabel("Password").fill("not the password");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "That email and password don't match." })).toBeVisible();
    await expect(page.getByLabel("Email")).toHaveValue(credentials.email);
    await expect(page).toHaveURL("/sign-in");

    // The right one signs them back in.
    await page.getByLabel("Password").fill(credentials.password);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page).toHaveURL("/");
    await expect(page.getByRole("heading", { level: 1, name: "Home" })).toBeVisible();
  });
});
