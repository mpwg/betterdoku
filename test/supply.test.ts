// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "bun:test";
import pack from "../web/puzzles.json";
import { initial } from "../web/storage.ts";
import { take, accept } from "../web/supply.ts";
test("prefer verified local output, then fresh pack, then rename digits as a reserve", () => {
  const profile = initial();
  const p = pack[1];
  expect(accept(profile, p)).toBe(true);
  expect(accept(profile, p)).toBe(false);
  expect(take(profile, [pack[0]], 0)).toEqual(p);
  expect(take(profile, [pack[0]], 0)).toEqual(pack[0]);
  profile.recent.push(pack[0].puzzle);
  const extra = take(profile, [pack[0]], 0);
  expect(extra.level).toBe(0);
  expect(extra.puzzle).not.toEqual(pack[0].puzzle);
  expect(extra.puzzle.replace(/[1-9]/g, "x")).toEqual(
    pack[0].puzzle.replace(/[1-9]/g, "x"),
  );
});
