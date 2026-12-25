import type { Page } from "@playwright/test";

import {
  adminClient,
  createAccount,
  deleteAccount,
  expect,
  linkCookiesOf,
  test,
  type Account,
} from "./support/accounts";
import { imageFilesUnder, removeImageFiles } from "./support/images";
import { notesOf, openCapture, openInbox, pickPhoto, rows } from "./support/inbox";
import { workspaceIdOf } from "./support/notes";

/**
 * One writer signs out while an image is on its way, and another signs in on
 * the same browser. The upload is kept back for 8 seconds, and with
 * `holdSaves` so is every save.
 */
async function signOutMidUpload(
  page: Page,
  baseURL: string,
  writer: Account,
  next: { cookies: { name: string; value: string }[] },
  holdSaves: boolean,
) {
  await page.context().clearCookies();
  await page.context().addCookies(await linkCookiesOf(writer, baseURL));
  await openInbox(page);
  await page.route("**/*", async (route) => {
    const request = route.request();
    const isAction = request.method() === "POST" && "next-action" in request.headers();
    const isUpload = request.method() !== "GET" && request.url().includes("/storage/v1/object/");
    if (isUpload || (isAction && holdSaves)) {
      await new Promise((resolve) => setTimeout(resolve, 8000));
    }
    await route.continue().catch(() => undefined);
  });
  await openCapture(page);
  await pickPhoto(page);
  await page.keyboard.press("Escape");
  if (!holdSaves) {
    // The capture is made; the file is on its way.
    await expect.poll(async () => (await notesOf(writer.id)).length).toBe(1);
  }

  const started = Date.now();
  await page.getByRole("button", { name: /workspace menu/ }).click();
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  // A capture still not saved is asked about first.
  if (holdSaves) await page.locator('[data-slot="leave-ask"]').getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL("/sign-in");
  // Signing out waits a second at most for the image it calls off.
  if (!holdSaves) expect(Date.now() - started).toBeLessThan(3000);

  await page.context().addCookies(next.cookies.map((cookie) => ({ ...cookie, url: baseURL })));
  await openInbox(page);
  // Long enough for everything held back to have gone through or been refused.
  await page.waitForTimeout(9000);
  await page.unrouteAll({ behavior: "ignoreErrors" });
  const workspace = await workspaceIdOf(writer.id);
  expect(await imageFilesUnder([workspace])).toEqual([]);
  expect((await adminClient().from("note_images").select("id").eq("workspace_id", workspace)).data).toEqual([]);
  expect(await notesOf(writer.id)).toEqual([]);
}

// Two writers on one browser: the worker's signed-in account and one more,
// made once for the file and signed in with a link, not the form.
test.describe("a shared browser", () => {
  // In order, in one worker, so the second writer is made once.
  test.describe.configure({ mode: "default" });

  let writer: Account;

  test.beforeAll(async () => {
    writer = await createAccount();
  });

  test.afterAll(async () => {
    if (!writer) return;
    const workspace = await workspaceIdOf(writer.id);
    await deleteAccount(writer.id);
    await removeImageFiles([workspace]);
  });

  test("A5 words not yet saved stay with the writer who typed them, not the next one to sign in", async ({
    page,
    baseURL,
    signedIn,
    workerAccount,
  }) => {
    // The other writer signs in on this browser; the worker's account comes after.
    await page.context().clearCookies();
    await page.context().addCookies(await linkCookiesOf(writer, baseURL!));
    await openInbox(page);
    // This capture's saves never reach the server; everything else does.
    await page.route("**/*", (route) =>
      route.request().postData()?.includes("A private thought") ? route.abort() : route.continue(),
    );
    await openCapture(page);
    await page.keyboard.type("A private thought");
    await page.keyboard.press("Escape");
    await expect(page.getByRole("status").filter({ hasText: "Not saved yet. Will retry." })).toBeVisible();

    await page.getByRole("button", { name: /workspace menu/ }).click();
    await page.getByRole("menuitem", { name: "Sign out" }).click();
    // Signing out asks first, and the words stay on the device for the writer who typed them.
    await page.locator('[data-slot="leave-ask"]').getByRole("button", { name: "Sign out" }).click();
    await expect(page).toHaveURL("/sign-in");
    await page.unrouteAll({ behavior: "ignoreErrors" });
    expect(await page.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith("hone:capture")))).toHaveLength(1);

    await page.context().addCookies(workerAccount.cookies.map((cookie) => ({ ...cookie, url: baseURL })));
    await openInbox(page);
    await expect(rows(page)).toHaveCount(0);
    // Long enough for any restore or retry to have run.
    await page.waitForTimeout(3000);
    await expect(page.getByText("A private thought")).toHaveCount(0);
    expect(await notesOf(signedIn.id)).toEqual([]);
    expect(await notesOf(writer.id)).toEqual([]);
  });

  test("A6 signing out while an image uploads, alone or with its capture held up too, leaves nothing for either writer", async ({
    page,
    baseURL,
    signedIn,
    workerAccount,
  }) => {
    // Each pass holds requests 8 seconds, and then gives them time to land or be refused.
    test.setTimeout(90_000);
    for (const holdSaves of [false, true]) {
      await signOutMidUpload(page, baseURL!, writer, workerAccount, holdSaves);
      await expect(rows(page)).toHaveCount(0);
      expect(await notesOf(signedIn.id)).toEqual([]);
    }
  });
});
