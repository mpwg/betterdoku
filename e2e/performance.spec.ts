// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "@playwright/test";

// These timings are observations. Correct inputs and visible results are assertions.
// A second animation frame allows a paint between the input and the observation.
// The estimate excludes device input latency and physical display scanout.
test("offline startup, 100 note toggles under generator load and ten new games", async ({
  browser,
  browserName,
  context,
  page,
}) => {
  await page.goto("./");
  await expect(page.locator('[data-offline="ready"]')).toHaveCount(1);
  await expect(page.locator('[data-save="saved"]')).toHaveCount(1);
  await page.close();

  // Measure from navigation to the first successful Note action on a fresh page
  // in the same browser context. The installed service worker may still be warm.
  await context.setOffline(true);
  const game = await context.newPage();
  await game.addInitScript(() => {
    function tryNoteMode() {
      const note = document.querySelector<HTMLButtonElement>(
        '[data-action="note"]',
      );
      if (!note || document.querySelectorAll("[data-cell]").length !== 81) {
        requestAnimationFrame(tryNoteMode);
        return;
      }
      note.click();
      requestAnimationFrame(() => {
        if (note.getAttribute("aria-pressed") === "true")
          performance.mark("betterdoku-interactive");
      });
    }
    requestAnimationFrame(tryNoteMode);
  });
  await game.goto("./");
  const tool = game.locator('[data-action="note"]');
  await expect(tool).toHaveAttribute("aria-pressed", "true");
  await expect(game.locator('[data-offline="ready"]')).toHaveCount(1);
  await game.waitForFunction(
    () => performance.getEntriesByName("betterdoku-interactive").length > 0,
  );
  const start = await game.evaluate(() => ({
    online: navigator.onLine,
    controller: navigator.serviceWorker.controller?.scriptURL,
    interactiveMs: performance.getEntriesByName("betterdoku-interactive")[0]
      ?.startTime,
  }));
  expect(start.online).toBe(false);
  expect(start.controller).toMatch(/\/betterdoku\/sw\.js$/);
  expect(Number.isFinite(start.interactiveMs)).toBe(true);

  const cell = game.locator('[data-cell="0"]');
  await cell.click();
  const key = game.locator("[data-key]:enabled").first();
  const digit = await key.getAttribute("data-key");
  expect(digit).toMatch(/^[1-9]$/);
  await expect(cell).toBeInViewport();

  const probe = await game.evaluateHandle(async (digit) => {
    // Keep an extra copy of the real worker busy even after the normal stock fills.
    const app = document.querySelector<HTMLScriptElement>(
      'script[type="module"]',
    )!;
    const worker = new Worker(new URL("./worker.js", app.src), {
      type: "module",
    });
    let generated = 0;
    let failure = "";
    await new Promise<void>((ready, reject) => {
      // Repeat the same batch for reproducible load. Results can repeat.
      const replenish = () => worker.postMessage({ seed: 22, level: 4 });
      worker.onmessage = ({ data }) => {
        if (data === null) {
          if (!generated) return reject(new Error("Empty level-four batch"));
          return replenish();
        }
        if (data.level !== 4 || !/^[0-9]{81}$/.test(data.puzzle)) {
          failure = "Invalid worker result";
          reject(new Error(failure));
          return;
        }
        generated++;
        ready();
      };
      worker.onerror = (error) => {
        failure = error.message || "Offline worker failed";
        reject(new Error(failure));
      };
      replenish();
    });

    const button = document.querySelector<HTMLButtonElement>(
      '[data-key="' + digit + '"]',
    )!;
    const cell = document.querySelector<HTMLElement>('[data-cell="0"]')!;
    type Sample = { ms: number; text: string; trusted: boolean };
    let sample: Promise<Sample> | undefined;
    function observe(event: MouseEvent) {
      const start = performance.now();
      sample = new Promise((resolve) =>
        requestAnimationFrame(() =>
          requestAnimationFrame(() => {
            resolve({
              ms: performance.now() - start,
              text: cell.innerText,
              trusted: event.isTrusted,
            });
          }),
        ),
      );
    }
    button.addEventListener("click", observe, true);
    return {
      read() {
        if (!sample) throw new Error("Missing digit click");
        const result = sample;
        sample = undefined;
        return result;
      },
      finish() {
        button.removeEventListener("click", observe, true);
        worker.terminate();
        return { generated, failure };
      },
    };
  }, digit);

  const times: number[] = [];
  for (let move = 0; move < 100; move++) {
    await key.click();
    const sample = await probe.evaluate((p) => p.read());
    expect(sample.trusted).toBe(true);
    expect(sample.text).toBe(move % 2 === 0 ? digit : "");
    times.push(sample.ms);
  }
  const worker = await probe.evaluate((p) => p.finish());
  await probe.dispose();
  expect(worker.failure).toBe("");
  expect(worker.generated).toBeGreaterThan(0);
  await expect(cell).toHaveText("");
  await expect(game.locator('[data-save="saved"]')).toHaveCount(1);
  times.sort((a, b) => a - b);

  // Chromium exposes main-thread JS heap use. Collect garbage before both
  // readings. These exclude separate workers and cannot show total process RAM.
  const session =
    browserName === "chromium" ? await context.newCDPSession(game) : undefined;
  async function heapBytes() {
    if (!session) return null;
    await session.send("HeapProfiler.collectGarbage");
    return (await session.send("Runtime.getHeapUsage")).usedSize;
  }
  const before = await heapBytes();
  const board = game.locator("[data-cell]");
  for (let i = 0; i < 10; i++) {
    const previous = await board.allTextContents();
    await game.locator('[data-action="levels"]').click();
    await game.locator('[data-action="start-0"]').click();
    await expect(board).toHaveCount(81);
    expect(await board.allTextContents()).not.toEqual(previous);
    await expect(game.locator('[data-save="saved"]')).toHaveCount(1);
  }
  const after = await heapBytes();
  await session?.detach();

  const ms = (value: number) => Number(value.toFixed(1));
  console.log(
    "BetterDoku measurements",
    JSON.stringify({
      browser: browserName,
      version: browser.version(),
      viewport: game.viewportSize(),
      build: await game.locator("footer a[href*='/commit/']").textContent(),
      interactiveMs: ms(start.interactiveMs),
      noteMs: {
        p50: ms(times[49]),
        p95: ms(times[94]),
        max: ms(times[99]),
        within100: times.filter((t) => t <= 100).length,
      },
      generated: worker.generated,
      mainHeapBytes: { before, after },
    }),
  );
});
