import { expect, test } from "./support/accounts";

test("the sign-in page shows the name Hone and what it is", async ({ page }) => {
  await page.goto("/sign-in");

  await expect(page).toHaveTitle("Sign in · Hone");
  await expect(page.getByRole("heading", { level: 1, name: "Sign in to Hone" })).toBeVisible();
  await expect(
    page.getByText("A writing tool for people who want to keep thinking for themselves."),
  ).toBeVisible();
});
