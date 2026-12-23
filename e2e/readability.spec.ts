import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";

import { expect, test } from "./support/accounts";

const themes = ["light", "dark"] as const;
type Theme = (typeof themes)[number];

type Painted = { theme: string; background: string };

/** Before each page's first frame is painted, note its theme and the page colour behind everything. */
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

function storeTheme(page: Page, theme: Theme) {
  return page.addInitScript((stored) => localStorage.setItem("theme", stored), theme);
}

/**
 * Waits for every animation and transition on screen to finish, so a dialog
 * opening or a button fading in is measured as it settles, not halfway.
 * Endless ones, such as a loading pulse, never finish and are left out.
 */
async function settled(page: Page) {
  await page.waitForFunction(() =>
    document
      .getAnimations()
      .every((animation) => animation.playState !== "running" || animation.effect?.getComputedTiming().endTime === Infinity),
  );
}

/** Every element axe finds under the AA contrast floor, named with its screen. */
async function contrastFailures(page: Page, screen: string): Promise<string[]> {
  await settled(page);
  const { violations } = await new AxeBuilder({ page }).withRules(["color-contrast"]).analyze();
  return violations.flatMap((violation) =>
    violation.nodes.map((node) => `${screen}: ${node.target.join(" ")}: ${node.failureSummary?.replace(/\s+/g, " ")}`),
  );
}

test("A19 the landing, sign-in and sign-up pages keep their text readable in both themes, and paint in the stored one from the first frame", async ({
  page,
}) => {
  const failures: string[] = [];
  for (const theme of themes) {
    await page.emulateMedia({ colorScheme: theme });
    // The landing page, at the home address, on a laptop and a phone.
    for (const size of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
      await page.setViewportSize(size);
      await page.goto("/");
      await expect(page).toHaveURL(/\/$/);
      await expect(page.getByRole("heading", { level: 1, name: "Do your own thinking." })).toBeVisible();
      await expect(page.locator("html")).toHaveClass(theme === "dark" ? /\bdark\b/ : /^(?!.*\bdark\b)/);
      failures.push(...(await contrastFailures(page, `landing ${size.width}px (${theme})`)));
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      if (overflow > 0) failures.push(`landing ${size.width}px (${theme}): ${overflow}px wider than the screen`);
    }
    await page.setViewportSize({ width: 1280, height: 720 });
    for (const screen of ["sign-in", "sign-up"]) {
      await page.goto(`/${screen}`);
      await expect(page.getByLabel("Email")).toBeVisible();
      await expect(page.locator("html")).toHaveClass(theme === "dark" ? /\bdark\b/ : /^(?!.*\bdark\b)/);
      failures.push(...(await contrastFailures(page, `${screen} (${theme})`)));
    }
  }
  expect(failures, failures.join("\n")).toEqual([]);

  // A theme chosen on this device holds on the signed-out pages too, whatever the device prefers.
  await watchFirstPaint(page);
  await page.emulateMedia({ colorScheme: "light" });
  await storeTheme(page, "dark");
  await page.goto("/sign-in");
  expect((await firstPaint(page)).theme).toBe("dark");
  // System on a dark device is dark from the first frame too.
  await page.addInitScript(() => localStorage.setItem("theme", "system"));
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/sign-up");
  expect((await firstPaint(page)).theme).toBe("dark");
});
