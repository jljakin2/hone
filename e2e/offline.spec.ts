import { expect, test } from "./support/accounts";
import { markdownOf } from "./support/editor";
import { seedPiece, writingOf } from "./support/pieces";

// Words typed on Write while offline were lost once (docs/lessons.md, 25 December 2026). This blocks a merge.
test("O1 words typed on Write while offline are kept on the device through leaving the page, and are saved once the connection is back", async ({
  page,
  context,
  signedIn,
}) => {
  const pieceId = await seedPiece(signedIn.id, { claim: "Think on paper first", ideas: ["Name the claim"] });
  await page.goto(`/pieces/${pieceId}/write`);
  const paragraph = () => page.getByRole("group", { name: /Name the claim/ }).getByRole("textbox");
  await paragraph().click();

  await context.setOffline(true);
  await paragraph().pressSequentially("Typed with no connection.");
  await expect(page.getByRole("status").filter({ hasText: "Offline. Your words are kept on this device." })).toBeVisible();
  // Nothing has reached the server; the words are on the device.
  expect(await writingOf(pieceId)).toEqual([]);
  expect(await page.evaluate(() => Object.keys(localStorage).some((key) => key.startsWith("hone:paragraph:")))).toBe(true);
  await page.goto("about:blank");

  // Back online on another page: the words go from there, with nothing to press.
  await context.setOffline(false);
  await page.goto("/inbox");
  await expect
    .poll(async () => (await writingOf(pieceId)).flatMap((one) => one.sentences.map((sentence) => sentence.text)))
    .toEqual(["Typed with no connection."]);

  await page.goto(`/pieces/${pieceId}/write`);
  await expect.poll(() => markdownOf(paragraph())).toBe("Typed with no connection.");
});
