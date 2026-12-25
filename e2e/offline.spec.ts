import { createAccount, deleteAccount, expect, linkCookiesOf, test } from "./support/accounts";
import { markdownOf } from "./support/editor";
import { seedPiece, writingOf } from "./support/pieces";

// Words typed on Write with no connection were lost once, and again on signing
// out (docs/lessons.md, 25 December 2026). This blocks a merge.
test("O1 words typed on Write with the connection cut are kept on the device through signing out, and are saved when their writer is back", async ({
  page,
  baseURL,
}) => {
  // A writer of its own, signed in with a link: signing out here must not end the worker account's session.
  const writer = await createAccount();
  try {
    await page.context().addCookies(await linkCookiesOf(writer, baseURL!));
    const pieceId = await seedPiece(writer.id, { claim: "Think on paper first", ideas: ["Name the claim"] });
    const sentences = async () => (await writingOf(pieceId)).flatMap((one) => one.sentences.map((sentence) => sentence.text));
    const keptHere = () => page.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith("hone:paragraph:")).length);
    const ask = page.locator('[data-slot="leave-ask"]');
    const signOut = async () => {
      await page.getByRole("button", { name: /workspace menu/ }).click();
      await page.getByRole("menuitem", { name: "Sign out" }).click();
      await expect(ask).toContainText("1 thing is not saved yet");
      await expect(ask).toContainText("It stays on this device for you.");
      await ask.getByRole("button", { name: "Sign out" }).click();
    };

    await page.goto(`/pieces/${pieceId}/write`);
    const paragraph = () => page.getByRole("group", { name: /Name the claim/ }).getByRole("textbox");
    await paragraph().click();

    // Cut at the route: no request from this browser reaches Hone or the database.
    await page.context().route("**/*", (route) => route.abort("internetdisconnected"));
    await paragraph().pressSequentially("Typed with no connection.");
    await expect(page.getByRole("status").filter({ hasText: "Not saved yet. Will retry." })).toBeVisible();
    expect(await sentences()).toEqual([]);
    expect(await keptHere()).toBe(1);

    // Signing out asks first, and says so when it could not reach the server. The words stay.
    await signOut();
    await expect(ask).toContainText("You’re still signed in");
    await ask.getByRole("button", { name: "OK" }).click();
    expect(await keptHere()).toBe(1);

    // Now the sign-out gets through and the saves still do not: signed out, the words are still on the device.
    await page.context().unrouteAll({ behavior: "ignoreErrors" });
    await page.context().route("**/*", (route) => {
      const request = route.request();
      const save = request.method() === "POST" && new URL(request.url()).pathname !== "/sign-out";
      return save ? route.abort("internetdisconnected") : route.continue();
    });
    await signOut();
    await expect(page).toHaveURL("/sign-in");
    expect(await keptHere()).toBe(1);
    expect(await sentences()).toEqual([]);

    // Back online and signed in again: the words go from whichever page opens, with nothing to press.
    await page.context().unrouteAll({ behavior: "ignoreErrors" });
    await page.context().addCookies(await linkCookiesOf(writer, baseURL!));
    await page.goto("/inbox");
    await expect.poll(sentences).toEqual(["Typed with no connection."]);

    await page.goto(`/pieces/${pieceId}/write`);
    await expect.poll(() => markdownOf(paragraph())).toBe("Typed with no connection.");
    await expect.poll(keptHere).toBe(0);
  } finally {
    await deleteAccount(writer.id);
  }
});
