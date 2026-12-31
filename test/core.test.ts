// SPDX-License-Identifier: AGPL-3.0-or-later
import { test, expect } from "bun:test";
import { init } from "../web/core.ts";
import pack from "../web/puzzles.json";
test("Wasm agrees with native generation, applies moves, detects errors and validates saved games", async () => {
  const core = await init(
    await Bun.file(
      "target/wasm32-unknown-unknown/release/betterdoku_wasm.wasm",
    ).arrayBuffer(),
  );
  expect(core.generate(201053, 0)).toEqual(pack[0]);
  const snapshot = core.open(pack[0], "assisted", false);
  if ("error" in snapshot) throw new Error(snapshot.error);
  const { game } = snapshot;
  expect(core.valid(game)).toBe(true);
  expect(core.valid({ ...game, notes: [] })).toBe(false);
  const hint = core.hint(game);
  if (!hint.step?.place) throw new Error("expected a naked single");
  const [cell, digit] = hint.step.place;
  expect(
    core.apply(game, { type: "set", cells: [cell], digit }).game.grid[cell],
  ).toBe(String(digit));
  const wrong = core.apply(game, { type: "strike", cells: [cell], digit });
  expect(core.hint(wrong.game).error).toBe("wrong-strike");
  expect(core.open({ puzzle: ".".repeat(81) }, "custom", false)).toEqual({
    error: "multiple",
  });
  expect(core.exercise(0).step.tech).toBe(0);
});

test("rebuild scoring metadata in old saves from the original givens", async () => {
  const core = await init(
    await Bun.file(
      "target/wasm32-unknown-unknown/release/betterdoku_wasm.wasm",
    ).arrayBuffer(),
  );
  const start = core.open(pack[0], "assisted", false);
  if ("error" in start) throw Error(start.error);
  expect(core.rate(pack[0].puzzle)?.techniques).toHaveLength(43);
  expect(core.regrade({ ...start.game, score: 57, techniques: [0] })).toEqual(
    start.game,
  );
});
