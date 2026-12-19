import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { _electron as electron, expect, test, type ElectronApplication } from "@playwright/test";

import { createAccount, deleteAccount, type Account } from "../../e2e/support/accounts";
import { seedNotes } from "../../e2e/support/notes";

const main = path.join(__dirname, "..", "dist", "main.js");

// The shell opens the local production build, never the hosted site.
function launch(baseURL: string, userData: string) {
  return electron.launch({
    // Linux runners refuse Chromium's own sandbox to an unprivileged user; the
    // window's renderer sandbox is set in the shell and is not affected.
    args: process.platform === "linux" ? [main, "--no-sandbox"] : [main],
    env: { ...process.env, HONE_DESKTOP_URL: baseURL, HONE_DESKTOP_USER_DATA: userData },
  });
}

test("D1 the writer signs in once in the desktop window, sees their notes, stays signed in after quitting and reopening, and outside links leave the window", async ({
  baseURL,
}) => {
  test.setTimeout(90_000);
  if (!baseURL) throw new Error("The desktop config sets baseURL.");
  const userData = await mkdtemp(path.join(tmpdir(), "hone-desktop-"));
  const apps: ElectronApplication[] = [];
  let account: Account | undefined;

  try {
    account = await createAccount();
    // Made on the web side of the same account; it goes when the account is deleted.
    await seedNotes(account.id, [{ title: "Written on the web", kind: "idea" }]);

    const first = await launch(baseURL, userData);
    apps.push(first);
    const page = await first.firstWindow();
    await expect(page).toHaveURL(`${baseURL}/sign-in`);
    await page.getByLabel("Email").fill(account.email);
    await page.getByLabel("Password").fill(account.password);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page).toHaveURL(`${baseURL}/`);
    await expect(page.getByRole("heading", { level: 1, name: "Home" })).toBeVisible();

    // An outside link goes to the system browser; the window stays on Hone.
    // The system browser is swapped for a list, and every page the window loads is noted.
    await first.evaluate(({ BrowserWindow, shell }) => {
      const record = globalThis as { opened?: string[]; loaded?: string[] };
      record.opened = [];
      record.loaded = [];
      shell.openExternal = async (url: string) => {
        record.opened?.push(url);
      };
      BrowserWindow.getAllWindows()[0].webContents.on("did-navigate", (_event, url) => record.loaded?.push(url));
    });
    // localhost is another origin than 127.0.0.1, served by the same fast local
    // server, so the window would load it at once if the shell let it.
    const elsewhere = `http://localhost:${new URL(baseURL).port}/notecards`;
    await page.evaluate(() => {
      window.open("https://example.com/", "_blank");
    });
    await page.evaluate((url) => {
      window.location.href = url;
    }, elsewhere);
    await expect
      .poll(() => first.evaluate(() => (globalThis as { opened?: string[] }).opened))
      .toEqual(["https://example.com/", elsewhere]);
    // Time for that server to have answered, had the window gone to it.
    await new Promise((settled) => setTimeout(settled, 1_500));
    // Asked of Electron itself: Playwright keeps waiting on a navigation the shell cancelled.
    const after = await first.evaluate(({ BrowserWindow }) => ({
      windows: BrowserWindow.getAllWindows().map((window) => window.webContents.getURL()),
      loaded: (globalThis as { loaded?: string[] }).loaded,
    }));
    expect(after).toEqual({ windows: [`${baseURL}/`], loaded: [] });
    await first.close();

    // Reopened with the same user-data folder, the writer is still signed in.
    const second = await launch(baseURL, userData);
    apps.push(second);
    const reopened = await second.firstWindow();
    await expect(reopened).toHaveURL(`${baseURL}/`);
    await expect(reopened.getByRole("heading", { level: 1, name: "Home" })).toBeVisible();
    await reopened.goto(`${baseURL}/notecards`);
    await expect(reopened.getByText("Written on the web")).toBeVisible();
  } finally {
    for (const app of apps) await app.close();
    if (account) await deleteAccount(account.id);
    await rm(userData, { recursive: true, force: true });
  }
});
