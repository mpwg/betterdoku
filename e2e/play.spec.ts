// SPDX-License-Identifier: AGPL-3.0-or-later
import { test, expect, type Page } from "@playwright/test";
const action = (p: Page, key: string) =>
  p
    .locator('[data-action="' + key + '"]')
    .first()
    .click();
const cell = (p: Page, i: number) => p.locator('[data-cell="' + i + '"]');
const key = (p: Page, i: number) => p.locator('[data-key="' + i + '"]');
const example =
  ".34678912672195348198342567859761423426853791713924856961537284287419635345286179";
test.beforeEach(async ({ page }) => {
  await page.goto("./");
  await expect(page.getByRole("gridcell")).toHaveCount(81);
});
test("finish a custom game by keyboard and resume without double credit", async ({
  page,
}) => {
  await action(page, "menu");
  await action(page, "custom");
  await page.locator("textarea").fill(example);
  await action(page, "import");
  await cell(page, 0).click();
  await page.keyboard.press("5");
  await expect(page.locator("dialog[open]")).toContainText("Gelöst");
  await expect(page.locator('[data-save="saved"]')).toHaveCount(1);
  await page.reload();
  await expect(page.locator("dialog[open]")).toContainText("Gelöst");
  await action(page, "again");
  await expect(cell(page, 0)).toHaveText("");
});
test("pencil, undo and translated offline resume", async ({
  page,
  context,
}) => {
  await expect(
    page.locator('a[href="https://games.gehri.xyz/"]').first(),
  ).toHaveText("Alle Spiele");
  await action(page, "note");
  await cell(page, 0).click();
  const digit = await page
    .locator("[data-key]:enabled")
    .first()
    .getAttribute("data-key");
  await key(page, Number(digit)).click();
  await expect(cell(page, 0)).toHaveText(digit!);
  await action(page, "undo");
  await expect(cell(page, 0)).toHaveText("");
  await key(page, Number(digit)).click();
  await action(page, "settings");
  await page.locator("#lang").selectOption("en");
  await page.locator("#layout").selectOption("row");
  await action(page, "close");
  await expect(page.locator('[data-save="saved"]')).toHaveCount(1);
  await expect(page.locator('[data-offline="ready"]')).toHaveCount(1, {
    timeout: 15000,
  });
  await context.setOffline(true);
  await page.reload();
  await expect(cell(page, 0)).toHaveText(digit!);
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(
    page.locator("a[href='https://games.gehri.xyz/']").first(),
  ).toHaveText("All games");
  await action(page, "menu");
  await page.locator('dialog [data-action="daily"]').click();
  await expect(page.locator("[data-daily]")).toHaveCount(15);
});

test("credits and unchanged upstream license remain available offline", async ({
  page,
  context,
}) => {
  await expect(page.locator('[data-offline="ready"]')).toHaveCount(1);
  await context.setOffline(true);
  await action(page, "settings");
  await page
    .getByRole("button", { name: "Kermalis (Zlib)" })
    .click({ timeout: 1800 });
  await expect(page.locator("dialog pre")).toContainText(
    "The zlib/libpng License",
  );
  await expect(page.locator("dialog pre")).toContainText("Kermalis");
});
test("hint content is reachable without scrolling on a phone", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await action(page, "hint");
  await expect(page.locator(".further")).toBeInViewport({ timeout: 1000 });
});
test("a stale window cannot double-credit a win", async ({ page, context }) => {
  await action(page, "menu");
  await action(page, "custom");
  await page.locator("textarea").fill(example);
  await action(page, "import");
  await expect(page.locator('[data-save="saved"]')).toHaveCount(1);
  const older = await context.newPage();
  await older.goto("./");
  await expect(older.getByRole("gridcell")).toHaveCount(81);
  await cell(page, 0).click();
  await page.keyboard.press("5");
  await expect(page.locator('[data-save="saved"]')).toHaveCount(1);
  await cell(older, 0).click();
  await older.keyboard.press("5");
  await expect(older.locator("dialog[open]")).toContainText("anderes Fenster");
  await action(older, "load");
  await expect(older.locator("dialog[open]")).toContainText("Gelöst");
  await expect(older.locator("dialog[open]")).toContainText("1/3");
});
