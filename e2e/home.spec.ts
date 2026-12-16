import { expect, signedInTest, test } from "./support/accounts";
import { seedNotes } from "./support/notes";
import { seedBoard, seedPiece } from "./support/pieces";

test("the sign-in page shows the name Hone and what it is", async ({ page }) => {
  await page.goto("/sign-in");

  await expect(page).toHaveTitle("Sign in · Hone");
  await expect(page.getByRole("heading", { level: 1, name: "Sign in to Hone" })).toBeVisible();
  await expect(
    page.getByText("A writing tool for people who want to keep thinking for themselves."),
  ).toBeVisible();
});

signedInTest(
  "home shows the essay to continue at its step, what waits in the inbox and the notes touched last",
  async ({ page, signedIn }) => {
    const [paper] = await seedNotes(signedIn.id, [
      { title: "Paper beats screens", kind: "idea" },
      { title: "Slow is smooth", kind: "quote" },
      { title: "Heard on the train", inInbox: true },
      { title: "A walk clears the outline", inInbox: true },
    ]);
    await seedPiece(signedIn.id, { claim: "Drafts go stale when the claim is vague", ideas: ["Name it"] });
    const pieceId = await seedPiece(signedIn.id, { claim: "Think on paper first", ideas: ["Name the claim"], notes: [paper] });
    await seedBoard(pieceId, [{ idea: "Name the claim", x: 0, y: 0 }]);

    await page.goto("/");
    await expect(page).toHaveTitle("Home · Hone");
    await expect(page.getByRole("heading", { level: 1, name: "Home" })).toBeVisible();

    const main = page.getByRole("main");
    const next = main.getByRole("region", { name: "Continue" });
    await expect(next.getByRole("heading", { name: "Think on paper first" })).toBeVisible();
    await expect(next).toContainText("Arrange");

    const essays = main.getByRole("region", { name: "Essays in progress" });
    await expect(essays.getByRole("link", { name: /Drafts go stale when the claim is vague/ })).toContainText("Ideas");
    await expect(essays.getByRole("link", { name: /Drafts go stale/ })).toHaveAttribute("href", /\/pieces\/[0-9a-f-]+$/);

    const inbox = main.getByRole("region", { name: /^Inbox/ });
    await expect(inbox.getByRole("heading")).toHaveText(/2 waiting/);
    await expect(inbox.getByRole("link", { name: /Heard on the train/ })).toBeVisible();
    await expect(inbox.getByRole("link", { name: /A walk clears the outline/ })).toBeVisible();

    const recent = main.getByRole("region", { name: "Recently touched notes" });
    await expect(recent.getByRole("link", { name: /Paper beats screens/ })).toBeVisible();
    await expect(recent.getByRole("link", { name: /Slow is smooth/ })).toBeVisible();
    await expect(recent.getByRole("link", { name: /Heard on the train/ })).toHaveCount(0);

    // One primary action on the page, and it continues the writing in one click.
    await expect(main.locator(".bg-primary")).toHaveCount(1);
    await next.getByRole("link", { name: "Continue at Arrange" }).click();
    await expect(page).toHaveURL(`/pieces/${pieceId}/arrange`);
  },
);

signedInTest("a new writer sees a first step instead of an empty home, and it leads to a new note", async ({ page }) => {
  await page.goto("/");
  const main = page.getByRole("main");

  await expect(main.getByRole("heading", { name: "Start with a thought" })).toBeVisible();
  await expect(main.getByRole("region")).toHaveCount(0);
  await expect(main.getByRole("link", { name: "Start a piece" })).toHaveAttribute("href", "/pieces/new");
  await expect(main.getByRole("link", { name: /import/i })).toHaveAttribute("href", "/import");

  await main.getByRole("link", { name: "New note" }).click();
  await expect(page).toHaveURL("/inbox");
  await expect(page.getByRole("textbox", { name: "New capture" })).toBeFocused();
});

signedInTest("no screen links to the old shell comparison, and it is gone", async ({ page }) => {
  for (const path of ["/", "/inbox", "/notecards", "/essays", "/import", "/export"]) {
    await page.goto(path);
    await expect(page.getByRole("navigation", { name: "Sections" })).toBeVisible();
    await expect(page.locator('a[href^="/shell"]'), `${path} links to /shell`).toHaveCount(0);
  }
  for (const path of ["/shell", "/shell/a", "/shell/b"]) {
    expect((await page.goto(path))?.status(), path).toBe(404);
  }
});
