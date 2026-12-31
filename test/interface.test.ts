// SPDX-License-Identifier: AGPL-3.0-or-later
import { test, expect } from "bun:test";
import { messages, translate, type Key } from "../web/strings.ts";
import { peers, allowed, duplicates, clock } from "../web/board.ts";
test("both translations provide exactly the same named arguments", () => {
  const keys = (text: string) => text.match(/\{\w+\}/g)?.sort() ?? [];
  for (const [k, [de, en]] of Object.entries(messages)) {
    expect(keys(de)).toEqual(keys(en));
    expect(translate("de", k as Key)).toBeTruthy();
    expect(translate("en", k as Key)).toBeTruthy();
  }
});
test("same row column and block, smart keys, classical daily restrictions", () => {
  expect(peers(0, 20)).toBe(true);
  expect(peers(0, 40)).toBe(false);
  expect(peers(40, 44)).toBe(true);
  expect(peers(40, 13)).toBe(true);
  expect(duplicates("110000000" + "0".repeat(72))).toEqual(new Set([0, 1]));
  expect(allowed([1, 4], [0, 2, 0, 0, 4], true, 1)).toBe(false);
  expect(allowed([1, 4], [0, 2, 0, 0, 4], true, 3)).toBe(true);
  expect(allowed([1], [0, 2], false, 1)).toBe(true);
  expect(clock(3605)).toBe("1:00:05");
});
