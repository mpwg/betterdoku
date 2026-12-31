// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Profile } from "./storage.ts";
import type { Puzzle } from "./core.ts";
export function accept(p: Profile, proposal: Puzzle) {
  if (
    p.recent.includes(proposal.puzzle) ||
    p.stock.some((x) => x.puzzle === proposal.puzzle) ||
    p.stock.filter((x) => x.level === proposal.level).length >= 4
  )
    return false;
  p.stock.push(proposal);
  return true;
}
export function take(p: Profile, pack: Puzzle[], level: number) {
  const i = p.stock.findIndex(
    (x) => x.level === level && !p.recent.includes(x.puzzle),
  );
  if (i !== -1) return p.stock.splice(i, 1)[0];
  const matches = pack.filter((x) => x.level === level);
  const fresh = matches.filter((x) => !p.recent.includes(x.puzzle));
  if (fresh.length) return fresh[Math.floor(Math.random() * fresh.length)];
  for (let rotation = 1; rotation < 9; rotation++) {
    for (const source of matches) {
      const puzzle = source.puzzle.replace(/[1-9]/g, (n) =>
        String(1 + ((Number(n) - 1 + rotation) % 9)),
      );
      if (!p.recent.includes(puzzle)) return { ...source, puzzle };
    }
  }
  return matches[0];
}
export class Supply {
  private worker?: Worker;
  private level = 0;
  constructor(
    private p: Profile,
    private changed: () => void,
  ) {
    document.addEventListener("visibilitychange", () =>
      this.refresh(this.level),
    );
  }
  refresh(level: number) {
    this.level = level;
    this.worker?.terminate();
    if (
      document.hidden ||
      this.p.stock.filter((x) => x.level === level).length >= 3
    )
      return;
    try {
      const worker = (this.worker = new Worker(
        new URL("./worker.js", import.meta.url),
        { type: "module" },
      ));
      worker.onmessage = ({ data }: { data: Puzzle | null }) => {
        if (worker !== this.worker) return;
        if (data === null) {
          worker.terminate();
          return;
        }
        if (accept(this.p, data)) this.changed();
      };
      worker.onerror = () => worker.terminate();
      worker.postMessage({
        level,
        seed: crypto.getRandomValues(new Uint32Array(1))[0],
      });
    } catch {
      /* The verified pack remains usable without a Worker. */
    }
  }
}
