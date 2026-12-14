import type { Page } from "@playwright/test";

import { expect, signedInTest as test } from "./support/accounts";

async function sidebarWidth(page: Page) {
  // The part of shadcn's sidebar that takes up width on a desktop. The loading
  // skeleton has one too, so pick the one with the sections in it.
  const box = await page
    .locator('[data-slot="sidebar-container"]')
    .filter({ has: page.getByRole("navigation", { name: "Sections" }) })
    .boundingBox();
  return box?.width ?? 0;
}

test("the sidebar can be collapsed to an icon rail and expanded again, and stays as the writer left it", async ({
  page,
}) => {
  await page.goto("/notecards");
  const sections = page.getByRole("navigation", { name: "Sections" });

  // Open by default, with the sections named.
  await expect(sections.getByRole("link", { name: "Inbox" })).toBeVisible();
  await expect(sections.getByText("Notecards")).toBeVisible();
  await expect.poll(() => sidebarWidth(page)).toBeGreaterThan(200);

  await page.getByRole("button", { name: "Toggle sidebar", exact: true }).click();
  await expect.poll(() => sidebarWidth(page)).toBeLessThan(64);
  await expect(sections.getByText("Notecards")).toBeHidden();

  // Each icon still names its section.
  await sections.getByRole("link", { name: "Inbox" }).hover();
  // Base UI tooltips have no role: the link's own name is what is read out.
  await expect(page.locator('[data-slot="tooltip-content"]')).toHaveText("Inbox");

  await page.reload();
  await expect.poll(() => sidebarWidth(page)).toBeLessThan(64);

  await sections.getByRole("link", { name: "Inbox" }).click();
  await expect(page).toHaveURL("/inbox");
  await expect.poll(() => sidebarWidth(page)).toBeLessThan(64);

  // The keyboard shortcut opens it again.
  await page.locator("body").press("ControlOrMeta+b");
  await expect.poll(() => sidebarWidth(page)).toBeGreaterThan(200);
  await expect(sections.getByText("Notecards")).toBeVisible();

  await page.reload();
  await expect.poll(() => sidebarWidth(page)).toBeGreaterThan(200);
});

test("the frame holds its shape while it loads, with the sidebar as the writer left it", async ({ page }) => {
  await page.goto("/notecards");
  await page.getByRole("button", { name: "Toggle sidebar", exact: true }).click();
  await expect.poll(() => sidebarWidth(page)).toBeLessThan(64);

  // Before every frame is painted, note the widest sidebar on screen, the
  // loading skeleton's included.
  await page.addInitScript(() => {
    const painted: number[] = [];
    Object.assign(window, { painted });
    const watch = () => {
      const widths = [...document.querySelectorAll('[data-slot="sidebar-container"]')].map(
        (el) => el.getBoundingClientRect().width,
      );
      painted.push(Math.max(0, ...widths));
      requestAnimationFrame(watch);
    };
    requestAnimationFrame(watch);
  });
  await page.reload();
  await expect(page.getByRole("navigation", { name: "Sections" }).getByRole("link", { name: "Inbox" })).toBeVisible();

  const painted = await page.evaluate(() => (window as unknown as { painted: number[] }).painted);
  expect(painted.some((width) => width > 0)).toBe(true);
  expect(Math.max(...painted)).toBeLessThan(64);
});

test("on a phone the sidebar opens as a menu sheet", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/notecards");
  await expect(page.getByRole("navigation", { name: "Sections" })).toBeHidden();

  await page.getByRole("button", { name: "Toggle sidebar", exact: true }).click();
  const sheet = page.getByRole("dialog");
  await sheet.getByRole("link", { name: "Inbox" }).click();

  await expect(page).toHaveURL("/inbox");
  await expect(page.getByRole("dialog")).toBeHidden();
});
