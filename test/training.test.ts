// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "bun:test";
import type { Exercise } from "../web/core.ts";
import { attempt, startPractice, technique } from "../web/training.ts";

const single: Exercise = {
  puzzle: "012345670" + "0".repeat(72),
  grid: "012345678" + "0".repeat(72),
  masks: [256, ...Array(8).fill(0), ...Array(72).fill(511)],
  step: { tech: 0, cells: [0], place: [0, 9], remove: [] },
};

test("a single accepts a placement once and preserves the original puzzle", () => {
  const practice = startPractice(single, 0);
  expect(practice.remaining).toEqual([[0, 9]]);
  expect(practice.helped).toBe(false);
  expect(attempt(practice, 0, 9, "set")).toBe("solved");
  expect(practice.grid).toBe("912345678" + "0".repeat(72));
  expect(practice.puzzle).toBe(single.puzzle);
  expect(practice.masks[0]).toBe(0);
  expect(practice.remaining).toEqual([]);
  expect(attempt(practice, 0, 9, "set")).toBe("wrong");
});

const pair: Exercise = {
  puzzle: "0".repeat(81),
  grid: "0".repeat(81),
  masks: Array(81).fill(511),
  step: {
    tech: 2,
    cells: [0, 1],
    place: null,
    remove: [
      [2, 1],
      [2, 9],
      [11, 9],
    ],
  },
};
pair.masks[0] = pair.masks[1] = 257;
for (const i of [3, 4, 5, 6, 7, 8, 9, 10, 18, 19, 20]) pair.masks[i] = 254;
pair.masks[11] = 510;

test("eliminations accept arbitrary order and accumulate several strikes on one cell", () => {
  const practice = startPractice(pair, 0);
  expect(attempt(practice, 11, 9, "strike")).toBe("next");
  expect(attempt(practice, 2, 9, "strike")).toBe("next");
  expect(practice.remaining).toEqual([[2, 1]]);
  expect(attempt(practice, 2, 9, "strike")).toBe("wrong");
  expect(attempt(practice, 2, 1, "strike")).toBe("solved");
  expect(practice.strikes[2]).toBe(257);
  expect(practice.masks[2]).toBe(254);
  expect(practice.strikes[11]).toBe(256);
  expect(practice.masks[11]).toBe(254);
  expect(practice.step.remove).toHaveLength(3);
  expect(pair.masks[2]).toBe(511);
});

test("wrong tools, cells or digits leave the exercise unchanged", () => {
  const practice = startPractice(pair, 0);
  const before = structuredClone(practice);
  for (const tool of ["note", "accent", "set"] as const) {
    expect(attempt(practice, 2, 1, tool)).toBe("wrong");
  }
  expect(attempt(practice, 11, 1, "strike")).toBe("wrong");
  expect(attempt(practice, 2, 3, "strike")).toBe("wrong");
  expect(practice).toEqual(before);
  expect(attempt(startPractice(single, 0), 0, 9, "strike")).toBe("wrong");
});

test("digit rotation wraps at nine, preserves empty cells and keeps the clue grid separate", () => {
  const practice = startPractice(single, 10);
  expect(practice.puzzle).toBe("023456780" + "0".repeat(72));
  expect(practice.grid).toBe("023456789" + "0".repeat(72));
  expect(practice.masks.slice(0, 10)).toEqual([1, 0, 0, 0, 0, 0, 0, 0, 0, 511]);
  expect(practice.step.place).toEqual([0, 1]);
  expect(attempt(practice, 0, 9, "set")).toBe("wrong");
  expect(attempt(practice, 0, 1, "set")).toBe("solved");
  expect(single.step.place).toEqual([0, 9]);
});

test("backward rotation keeps the pattern and maps both elimination targets and masks", () => {
  const practice = startPractice(pair, -1);
  expect(practice.step.cells).toEqual([0, 1]);
  expect(practice.step.tech).toBe(2);
  expect(practice.masks[0]).toBe(384);
  expect(practice.masks[11]).toBe(255);
  expect(practice.step.remove).toEqual([
    [2, 9],
    [2, 8],
    [11, 8],
  ]);
  expect(practice.remaining).toEqual(practice.step.remove);
  expect(attempt(practice, 11, 8, "strike")).toBe("next");
  expect(attempt(practice, 2, 8, "strike")).toBe("next");
  expect(attempt(practice, 2, 9, "strike")).toBe("solved");
  expect(practice.masks[2]).toBe(127);
  expect(pair.step.remove).toEqual([
    [2, 1],
    [2, 9],
    [11, 9],
  ]);
});

test("all solver exercises get distinct labels and localized instructions in both menus", () => {
  const german = new Set<string>();
  const english = new Set<string>();
  for (let id = 0; id <= 30; id++) {
    const de = technique(id, "de");
    const en = technique(id, "en");
    expect(de.name.trim()).toBeTruthy();
    expect(en.name.trim()).toBeTruthy();
    expect(de.description.trim()).toBeTruthy();
    expect(en.description.trim()).toBeTruthy();
    expect(de.description).not.toBe(en.description);
    german.add(de.name);
    english.add(en.name);
  }
  expect(german.size).toBe(31);
  expect(english.size).toBe(31);
});
