// SPDX-License-Identifier: AGPL-3.0-or-later
import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { init } from "../web/core.ts";

const dialog = (page: Page) => page.locator("dialog[open]");
const option = (page: Page, id: string) =>
  dialog(page).locator(`[data-action="${id}"]`).click();
const cell = (page: Page, index: number) =>
  page.locator(`[data-cell="${index}"]`);
const key = (page: Page, digit: string) =>
  page.locator(`[data-key="${digit}"]`);
const saved = (page: Page) =>
  expect(page.locator('[data-save="saved"]')).toBeVisible();

async function puzzle(page: Page) {
  await expect(dialog(page)).toHaveCount(0);
  const clues = (await page.getByRole("gridcell").allTextContents())
    .map((text) => text || "0")
    .join("");
  expect(clues).toMatch(/^[0-9]{81}$/);
  const bytes = await readFile(
    "target/wasm32-unknown-unknown/release/betterdoku_wasm.wasm",
  );
  const core = await init(Uint8Array.from(bytes).buffer);
  const snapshot = core.open({ puzzle: clues }, "custom", false);
  if ("error" in snapshot) throw new Error(snapshot.error);
  const empty = Array.from(clues).flatMap((d, i) => (d === "0" ? [i] : []));
  return { empty, solution: snapshot.game.solution };
}

async function fill(page: Page, empty: number[], solution: string) {
  for (const i of empty) {
    if (test.info().project.use.hasTouch) {
      await cell(page, i).tap();
      await key(page, solution[i]).tap();
    } else {
      await cell(page, i).click();
      await key(page, solution[i]).click();
    }
  }
}

async function won(page: Page) {
  await expect(dialog(page).getByRole("heading", { level: 2 })).toHaveText(
    "Gelöst!",
  );
  await saved(page);
}

async function stats(page: Page, mode: string) {
  await option(page, "menu");
  await option(page, "stats");
  const entry = dialog(page)
    .locator("details")
    .filter({ has: page.getByText(mode, { exact: true }) });
  await entry.locator("summary").click();
  return entry.locator("dl").first();
}

async function openMenu(page: Page) {
  await page.locator('header [data-action="menu"]').first().click();
}

async function startHearts(page: Page, mode: "arcade" | "eternal") {
  // Enable deliberate wrong answers even in a cell with a single legal candidate.
  await page.locator('header [data-action="settings"]').click();
  await dialog(page).locator("#smart").uncheck();
  await option(page, "close");
  await openMenu(page);
  await option(page, mode);
  await option(page, "start-0");
  await hearts(page, 3);
  return puzzle(page);
}

const hearts = (page: Page, count: number) =>
  expect(page.locator("#status .hearts")).toHaveAccessibleName(
    `Herzen ${count}`,
  );
const wrong = (solution: string, i: number) =>
  String((Number(solution[i]) % 9) + 1);

test.beforeEach(async ({ page }) => {
  await page.goto("./");
  await expect(page.getByRole("gridcell")).toHaveCount(81);
});

test("a completed beginner free game is credited once after a reload", async ({
  page,
}) => {
  await expect(page.locator("h1")).toHaveText("Freies Spiel");
  await expect(page.locator('[data-action="levels"]')).toContainText(
    "Einstieg",
  );
  const { empty, solution } = await puzzle(page);
  await fill(page, empty, solution);
  await won(page);
  await expect(dialog(page).locator("label b")).toHaveText("1/3");
  const result = await dialog(page).locator("dd").allTextContents();
  expect(result[2]).toBe("0");
  await page.reload();
  await won(page);
  const beginner = await stats(page, "Mit Hilfen");
  await expect(beginner.locator("dd")).toHaveText([
    "1 / 1",
    "100 %",
    "1",
    result[0],
    result[1],
    "1",
  ]);
});

test("classic daily disables assists, counts a replay once and extends only its own streak", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date(2026, 5, 12, 12));
  await page.locator('header [data-action="settings"]').click();
  await dialog(page).locator("#autoNotes").check();
  await dialog(page).locator("#autoBlock").check();
  await option(page, "close");
  await openMenu(page);
  await option(page, "daily");
  await option(page, "daily-classic-0");
  await expect(page.locator("#status")).toContainText("Klassisch");
  await expect(page.locator(".pencil")).toHaveCount(0);
  const { empty, solution } = await puzzle(page);
  await key(page, "7").click();
  await expect(page.locator(".cell.excluded,.cell.match")).toHaveCount(0);
  await cell(page, empty[0]).click();
  await expect(page.locator("[data-key]:enabled")).toHaveCount(9);
  await page.locator('[data-action="more"]').click();
  await option(page, "autonote");
  await expect(page.locator("#notice")).toContainText("Spielhilfen aus");
  await expect(page.locator(".pencil")).toHaveCount(0);

  // Keep two cells in one block for the end. Even an accurate singleton
  // note must remain a note when the other cell is entered.
  const box = (i: number) => Math.floor(i / 27) * 3 + Math.floor((i % 9) / 3);
  const last = empty.find((i) =>
    empty.some((j) => j !== i && box(j) === box(i)),
  )!;
  const before = empty.find((j) => j !== last && box(j) === box(last))!;
  await fill(
    page,
    empty.filter((i) => i !== last && i !== before),
    solution,
  );
  await page.locator('[data-action="note"]').click();
  await fill(page, [last], solution);
  await page.locator('[data-action="set"]').click();
  await fill(page, [before], solution);
  await expect(cell(page, last).locator(".pencil")).toHaveText(solution[last]);
  await expect(page.locator("[data-key].done")).toHaveCount(0);
  await fill(page, [last], solution);
  await won(page);
  await option(page, "daily");
  await option(page, "daily-classic-0");
  await won(page);
  await option(page, "daily");
  await expect(dialog(page).locator("h3 b")).toHaveText([
    "1 Tag",
    "0 Tage",
    "0 Tage",
  ]);
  await option(page, "close");

  await page.clock.setFixedTime(new Date(2026, 5, 13, 12));
  await openMenu(page);
  await option(page, "daily");
  await option(page, "daily-classic-0");
  const tomorrow = await puzzle(page);
  await fill(page, tomorrow.empty, tomorrow.solution);
  await won(page);
  const beginner = await stats(page, "Klassisch");
  await expect(beginner.locator("dd").first()).toHaveText("2 / 2");
  await expect(
    dialog(page).locator("label strong").filter({ hasText: /Tag/ }),
  ).toHaveText(["2 Tage", "0 Tage", "0 Tage"]);
});

test("eternal carries points and quarter hearts to the next round and ends at zero", async ({
  page,
}) => {
  const { empty, solution } = await startHearts(page, "eternal");
  await expect(page.locator("#status")).toContainText("Runde 1");
  await page.locator('[data-action="more"]').click();
  await option(page, "recover");
  await expect(dialog(page)).toContainText("Wiederherstellung gesperrt");
  await expect(dialog(page).locator('[data-action="recoverNow"]')).toHaveCount(
    0,
  );
  await option(page, "close");

  await cell(page, empty[0]).click();
  await key(page, wrong(solution, empty[0])).click();
  await hearts(page, 2);
  await fill(page, empty, solution);
  await won(page);
  const score = await dialog(page).locator("dd").nth(1).innerText();
  await option(page, "nextRound");
  await expect(page.locator("#status")).toContainText("Runde 2");
  await expect(page.locator(".points strong")).toHaveText(score);
  await hearts(page, 2.25);
  await saved(page);
  await page.reload();
  await expect(page.locator("#status")).toContainText("Runde 2");
  await hearts(page, 2.25);
  const next = await puzzle(page);
  const first = next.empty[0];
  await cell(page, first).click();
  for (const life of [1.25, 0.25, 0]) {
    await key(page, wrong(next.solution, first)).click();
    await hearts(page, life);
  }
  await expect(dialog(page)).toContainText("Durchlauf beendet");
  await expect(dialog(page).locator('[data-action="nextRound"]')).toHaveCount(
    0,
  );
  const beginner = await stats(page, "Endlos");
  await expect(beginner.locator("dd").first()).toHaveText("1 / 2");
});

test("arcade charges one hint across all stages, permits play at zero and breaks the streak", async ({
  page,
}) => {
  const opening = await startHearts(page, "arcade");
  await fill(page, opening.empty, opening.solution);
  await won(page);
  await option(page, "again");
  await hearts(page, 3);
  const { empty, solution } = await puzzle(page);
  const streak = dialog(page)
    .locator("label")
    .filter({ hasText: "Arcade-Serie" })
    .locator("strong");
  await openMenu(page);
  await option(page, "stats");
  await expect(streak).toHaveText("1");
  await option(page, "close");
  await page.locator('[data-action="hint"]').click();
  await hearts(page, 2.75);
  await page.locator('[data-action="further"]').click();
  await page.locator('[data-action="further"]').click();
  await expect(page.locator(".cell.target")).toHaveCount(1);
  await page.locator('[data-action="hide"]').click();
  await page.locator('[data-action="hint"]').click();
  await hearts(page, 2.75);
  await page.locator('[data-action="hide"]').click();
  const first = empty[0];
  await fill(page, [first], solution);
  await page.locator('[data-action="undo"]').click();
  await hearts(page, 2.75);
  await cell(page, first).click();
  for (const life of [1.75, 0.75, 0]) {
    await key(page, wrong(solution, first)).click();
    await hearts(page, life);
    await expect(cell(page, first)).toHaveText("");
  }
  await expect(dialog(page)).toHaveCount(0);
  await openMenu(page);
  await option(page, "stats");
  await expect(streak).toHaveText("0");
  await option(page, "close");
  await fill(page, empty, solution);
  await won(page);
  await expect(dialog(page).locator("dd").last()).toHaveText("1");
  const beginner = await stats(page, "Arcade");
  await expect(beginner.locator("dd").first()).toHaveText("2 / 2");
  await expect(beginner.locator("dd").last()).toHaveText("1");
  await expect(streak).toHaveText("0");
});

test("recovery rolls back through the wrong strike and removes credit even after a reload", async ({
  page,
}) => {
  const { empty, solution } = await puzzle(page);
  const [first, excluded, later] = empty;
  await fill(page, [first], solution);
  const points = page.locator(".points strong");
  const prior = Number((await points.innerText()).replaceAll(".", ""));
  await page.locator('[data-action="strike"]').click();
  await fill(page, [excluded], solution);
  await expect(cell(page, excluded).locator(".crossed")).toHaveText(
    solution[excluded],
  );
  await page.locator('[data-action="set"]').click();
  await fill(page, [later], solution);
  await expect(cell(page, later)).toHaveText(solution[later]);
  await page.locator('[data-action="hint"]').click();
  await expect(page.locator("#notice")).toContainText(
    "Nimm die Streichung zurück",
  );
  await expect(cell(page, excluded)).toHaveAttribute("aria-selected", "true");
  await page.locator('[data-action="more"]').click();
  await option(page, "recover");
  await expect(dialog(page)).toContainText("keinen Lernfortschritt");
  await option(page, "recoverNow");
  await expect(page.locator("#notice")).toHaveText("Stand wiederhergestellt");
  await saved(page);
  await page.reload();
  await expect(cell(page, first)).toHaveText(solution[first]);
  await expect(cell(page, excluded)).toHaveText("");
  await expect(cell(page, later)).toHaveText("");
  await expect(points).toHaveText((prior - 5000).toLocaleString("de"));
  await fill(page, empty.slice(1), solution);
  await won(page);
  await expect(dialog(page).locator("dd").last()).toHaveText("0");
  await expect(dialog(page).locator("label b")).toHaveText("0/3");
});
