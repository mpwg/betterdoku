// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { init, type Step } from "../web/core.ts";

const dialog = (page: Page) => page.locator("dialog[open]");
const exercise = (page: Page, id: number) =>
  dialog(page).locator(`[data-action="exercise-${id}"]`);
const cell = (page: Page, i: number) => page.locator(`[data-cell="${i}"]`);
const key = (page: Page, n: number) => page.locator(`[data-key="${n}"]`);

async function openTraining(page: Page) {
  await page.locator('header [data-action="menu"]').first().click();
  await dialog(page).locator('[data-action="train"]').click();
  await expect(dialog(page).locator('[data-action^="exercise-"]')).toHaveCount(
    31,
  );
}

async function solver() {
  const bytes = await readFile(
    "target/wasm32-unknown-unknown/release/betterdoku_wasm.wasm",
  );
  return init(Uint8Array.from(bytes).buffer);
}

async function solve(page: Page, step: Step) {
  const moves = step.place ? [step.place] : step.remove.toReversed();
  for (const [i, digit] of moves) {
    await cell(page, i).click();
    await key(page, digit).click();
  }
  await expect(dialog(page)).toContainText("Übung geschafft");
  await dialog(page).locator('[data-action="train"]').click();
}

test.beforeEach(async ({ page }) => {
  await page.goto("./");
  await expect(page.getByRole("gridcell")).toHaveCount(81);
});

test("all 31 techniques can be learned by completing their first exercise without help", async ({
  page,
}) => {
  const core = await solver();
  await openTraining(page);
  for (let id = 0; id < 31; id++) {
    await test.step(`Complete exercise ${id}`, async () => {
      const entry = exercise(page, id);
      await expect(entry).toContainText("0/3");
      await entry.click();
      await solve(page, core.exercise(id).step);
      await expect(entry).toContainText("Gelernt");
    });
  }
  await expect(dialog(page).getByText("Gelernt", { exact: true })).toHaveCount(
    31,
  );
});

test("solving an exercise with a hint leaves it available for learning", async ({
  page,
}) => {
  const core = await solver();
  await openTraining(page);
  await exercise(page, 2).click();
  await page.locator('[data-action="hint"]').click();
  await solve(page, core.exercise(2).step);
  await expect(exercise(page, 2)).toContainText("0/3");
});

test("the tutorial walks through focusing, marking and crossing out a seven", async ({
  page,
}) => {
  await page.locator('header [data-action="help"]').click();
  await dialog(page).locator('[data-action="intro"]').click();
  await key(page, 7).click();
  await expect(
    page.getByText("Markiere die 7", { exact: false }),
  ).toBeVisible();
  await cell(page, 10).click();
  await key(page, 7).click();
  await expect(
    page.getByText("Streiche sie daher", { exact: false }),
  ).toBeVisible();
  await cell(page, 13).click();
  await key(page, 7).click();
  await expect(dialog(page)).toContainText("Jetzt kennst du den Zahlenfokus");
  await dialog(page).locator('[data-action="close"]').click();
  await expect(dialog(page)).toHaveCount(0);
});
