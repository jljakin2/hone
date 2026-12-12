import { expect, test } from "@playwright/test";

test("the home page shows the name Hone and what it is", async ({ page }) => {
  await page.goto("/");

  await expect(page).toHaveTitle("Hone");
  await expect(page.getByRole("heading", { level: 1, name: "Hone" })).toBeVisible();
  await expect(
    page.getByText(
      "A writing tool for people who want to keep thinking for themselves.",
    ),
  ).toBeVisible();
});
