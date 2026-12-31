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

test("the pointing tutorial shows a valid position and the actual candidates", async ({
  page,
}) => {
  await action(page, "intro");
  await expect(cell(page, 10)).toHaveText("79", { timeout: 700 });
  await expect(cell(page, 11)).toHaveText("789");
  await expect(cell(page, 13)).toHaveText("79");
  await expect(cell(page, 26)).toHaveText("7");
  await page.keyboard.press("7");
  await cell(page, 10).click();
  await page.keyboard.press("7");
  await cell(page, 13).click();
  await page.keyboard.press("7");
  await expect(page.locator("dialog[open]")).toContainText("9");
});
test("a layout switch, accidental gesture and pause preserve a note", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await action(page, "note");
  await cell(page, 0).click();
  await page.keyboard.press("4");
  await expect(cell(page, 0)).toHaveText("4");
  await action(page, "layout");
  await expect(page.locator("body")).toHaveAttribute("data-layout", "block");
  await page.setViewportSize({ width: 844, height: 390 });
  const loc = await cell(page, 2).boundingBox();
  if (!loc) throw Error();
  await page.mouse.move(loc.x + 5, loc.y + 5);
  await page.mouse.down();
  await page.locator("#board").dispatchEvent("pointercancel");
  await page.mouse.up();
  await expect(cell(page, 0)).toHaveAttribute("aria-selected", "true");
  await action(page, "pause");
  await action(page, "close");
  await expect(cell(page, 0)).toHaveText("4");
});
test("a digit can be focused and notes can be highlighted, crossed out and restored", async ({
  page,
}) => {
  await cell(page, 1).click();
  await expect(key(page, 5)).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".excluded").first()).toBeVisible();
  await action(page, "accent");
  await cell(page, 0).click();
  await page.keyboard.press("4");
  await expect(cell(page, 0).locator(".circled")).toHaveText("4");
  await action(page, "strike");
  await page.keyboard.press("4");
  await expect(cell(page, 0).locator(".crossed")).toHaveText("4");
  await action(page, "undo");
  await expect(cell(page, 0).locator(".circled")).toHaveText("4");
});
test("phone and tablet sizes keep game controls inside the viewport width", async ({
  page,
}) => {
  for (const [width, height] of [
    [320, 568],
    [667, 375],
    [768, 1024],
    [820, 1180],
    [1024, 768],
    [1366, 780],
  ]) {
    await page.setViewportSize({ width, height });
    await expect
      .poll(
        () =>
          page.evaluate(
            () => document.documentElement.scrollWidth - window.innerWidth,
          ),
        { timeout: 800 },
      )
      .toBeLessThanOrEqual(1);
    for (const target of ["#board", ".all", "#numbers", "#actions"]) {
      const box = await page.locator(target).boundingBox();
      expect(box, target).toBeTruthy();
      expect(box!.x, target + " " + width).toBeGreaterThanOrEqual(-1);
      expect(box!.x + box!.width, target + " " + width).toBeLessThanOrEqual(
        width + 1,
      );
    }
  }
});
