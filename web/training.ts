// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Exercise, Target, Tool } from "./core.ts";

export interface Practice extends Exercise {
  remaining: Target[];
  strikes: number[];
  helped: boolean;
}

export function startPractice(exercise: Exercise, rotation: number): Practice {
  const shift = ((rotation % 9) + 9) % 9;
  const rotate = (digit: number) => ((digit - 1 + shift) % 9) + 1;
  const grid = (text: string) =>
    text.replace(/[1-9]/g, (d) => String(rotate(Number(d))));
  const target = ([cell, digit]: Target): Target => [cell, rotate(digit)];
  const step = {
    tech: exercise.step.tech,
    cells: [...exercise.step.cells],
    place: exercise.step.place && target(exercise.step.place),
    remove: exercise.step.remove.map(target),
  };
  return {
    puzzle: grid(exercise.puzzle),
    grid: grid(exercise.grid),
    // The solver represents digits 1–9 as bits 0–8. Wrap within those nine bits.
    masks: exercise.masks.map(
      (mask) => ((mask << shift) | (mask >>> (9 - shift))) & 0x1ff,
    ),
    step,
    remaining: step.place ? [step.place] : [...step.remove],
    strikes: Array(81).fill(0),
    helped: false,
  };
}

export function attempt(
  practice: Practice,
  cell: number,
  digit: number,
  tool: Tool,
): "wrong" | "next" | "solved" {
  if (tool !== (practice.step.place ? "set" : "strike")) return "wrong";
  const index = practice.remaining.findIndex(
    ([i, d]) => i === cell && d === digit,
  );
  if (index < 0) return "wrong";
  practice.remaining.splice(index, 1);
  if (tool === "set") {
    practice.grid =
      practice.grid.slice(0, cell) + digit + practice.grid.slice(cell + 1);
    practice.masks[cell] = 0;
  } else {
    const bit = 1 << (digit - 1);
    practice.masks[cell] &= ~bit;
    practice.strikes[cell] |= bit;
  }
  return practice.remaining.length ? "next" : "solved";
}
