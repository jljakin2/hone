import type { Page } from "@playwright/test";

import { expect, signedInTest } from "./support/accounts";

type Painted = { theme: string; background: string };

/** Before the page's first frame is painted, note its theme and the page colour behind everything. */
async function watchFirstPaint(page: Page) {
  await page.addInitScript(() => {
    requestAnimationFrame(() => {
      const painted = {
        theme: document.documentElement.classList.contains("dark") ? "dark" : "light",
        background: getComputedStyle(document.documentElement).backgroundColor,
      };
      Object.assign(window, { painted });
    });
  });
}

async function firstPaint(page: Page): Promise<Painted> {
  const handle = await page.waitForFunction(() => (window as unknown as { painted?: Painted }).painted);
  return (await handle.jsonValue())!;
}

function theme(page: Page) {
  return page.locator("html");
}

/** Opens the theme choices in the workspace menu. */
async function openThemes(page: Page) {
  await page.getByRole("button", { name: /workspace menu/ }).click();
  await page.getByRole("menuitem", { name: "Theme" }).click();
  const themes = page.getByRole("menu").filter({ has: page.getByRole("menuitemradio") });
  await expect(themes.getByRole("menuitemradio")).toHaveText(["Light", "Dark", "System"]);
  return themes;
}

async function choose(page: Page, name: "Light" | "Dark" | "System") {
  const themes = await openThemes(page);
  await themes.getByRole("menuitemradio", { name }).click();
  await expect(page.getByRole("menu")).toHaveCount(0);
}

signedInTest("the theme menu offers Light, Dark and System, and the choice sticks on this device", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/inbox");
  await expect(theme(page)).not.toHaveClass(/\bdark\b/);

  await choose(page, "Dark");
  await expect(theme(page)).toHaveClass(/\bdark\b/);
  await openThemes(page);
  await expect(page.getByRole("menuitemradio", { name: "Dark" })).toBeChecked();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");

  await page.reload();
  await expect(theme(page)).toHaveClass(/\bdark\b/);
  await page.goto("/notecards");
  await expect(theme(page)).toHaveClass(/\bdark\b/);

  await choose(page, "Light");
  await page.emulateMedia({ colorScheme: "dark" });
  await page.reload();
  await expect(theme(page)).not.toHaveClass(/\bdark\b/);

  // System follows the device, now and when the device changes.
  await choose(page, "System");
  await expect(theme(page)).toHaveClass(/\bdark\b/);
  await page.emulateMedia({ colorScheme: "light" });
  await expect(theme(page)).not.toHaveClass(/\bdark\b/);
  await page.reload();
  await expect(theme(page)).not.toHaveClass(/\bdark\b/);
});

signedInTest("the first paint is already in the stored theme, on a hard reload and in a new tab", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/inbox");
  await choose(page, "Dark");
  const dark = await page.locator("html").evaluate((html) => getComputedStyle(html).backgroundColor);

  await watchFirstPaint(page);
  await page.reload();
  expect(await firstPaint(page)).toEqual({ theme: "dark", background: dark });

  // A new tab on the same device starts from nothing in memory.
  const tab = await page.context().newPage();
  await tab.emulateMedia({ colorScheme: "light" });
  await watchFirstPaint(tab);
  await tab.goto("/pieces/new");
  expect(await firstPaint(tab)).toEqual({ theme: "dark", background: dark });
  await tab.close();
});

signedInTest("the sign-in page and the first page after it paint in the stored theme", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.addInitScript(() => localStorage.setItem("theme", "dark"));
  await watchFirstPaint(page);

  // Signed out, the sign-in page has no menu, and still follows the choice.
  const session = await page.context().cookies();
  await page.context().clearCookies();
  await page.goto("/sign-in");
  expect((await firstPaint(page)).theme).toBe("dark");
  await expect(page.getByRole("button", { name: /workspace menu/ })).toHaveCount(0);

  // The first page with a session, as after signing in, without spending a sign-in.
  await page.context().addCookies(session);
  await page.goto("/");
  expect((await firstPaint(page)).theme).toBe("dark");
  await expect(page.getByRole("button", { name: /workspace menu/ })).toBeVisible();

  // System on a dark device is dark from the first frame too.
  await page.context().clearCookies();
  await page.addInitScript(() => localStorage.setItem("theme", "system"));
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/sign-up");
  expect((await firstPaint(page)).theme).toBe("dark");
});

signedInTest("in the icon rail, the workspace menu opens at a click, names itself on hover, and still holds the theme", async ({ page }) => {
  await page.goto("/inbox");
  await page.getByRole("button", { name: "Toggle sidebar", exact: true }).click();
  const rail = page
    .locator('[data-slot="sidebar"][data-state="collapsed"]')
    .filter({ has: page.getByRole("navigation", { name: "Sections" }) });
  await expect(rail).toBeVisible();

  // Nothing hidden in the rail sits over an icon: the middle of each is the icon itself.
  const covered = () => rail.evaluate((sidebar) =>
    [...sidebar.querySelectorAll<HTMLElement>('[data-slot="sidebar-menu-button"]')].flatMap((button) => {
      const box = button.getBoundingClientRect();
      if (!box.height) return [];
      const top = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
      return top && button.contains(top) ? [] : [`${button.textContent?.trim()} is under ${top?.textContent?.trim()}`];
    }),
  );
  await expect.poll(covered).toEqual([]);

  const icon = rail.getByRole("button", { name: /workspace menu/ });
  await icon.hover();
  await expect(page.locator('[data-slot="tooltip-content"]')).toHaveText("My workspace");
  const box = (await icon.boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await page.getByRole("menuitem", { name: "Theme" }).click();
  await expect(page.getByRole("menuitemradio")).toHaveText(["Light", "Dark", "System"]);
});
