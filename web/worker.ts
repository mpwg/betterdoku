// SPDX-License-Identifier: AGPL-3.0-or-later
import { init } from "./core.ts";
const core = init();
const worker = self as unknown as DedicatedWorkerGlobalScope;
worker.onmessage = async ({
  data: { seed, level },
}: MessageEvent<{ seed: number; level: number }>) => {
  const solver = await core;
  let found = 0;
  for (let n = 0; n < 192 && found < 3; n++) {
    const puzzle = solver.generate((seed + n) >>> 0, level);
    if (puzzle?.level === level) {
      worker.postMessage(puzzle);
      found++;
    }
    if (n % 4 === 3) await new Promise((resolve) => setTimeout(resolve, 12));
  }
  worker.postMessage(null);
};
