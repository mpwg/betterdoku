// SPDX-License-Identifier: AGPL-3.0-or-later
import { test, expect } from "bun:test";
import "fake-indexeddb/auto";
import {
  initial,
  calendar,
  dayNumber,
  dailyModes,
  streak,
  finish,
  begin,
  Database,
  restore,
  study,
  newStats,
} from "../web/storage.ts";
import { init, type Game } from "../web/core.ts";
import pack from "../web/puzzles.json";
const core = await init(
  await Bun.file(
    "target/wasm32-unknown-unknown/release/betterdoku_wasm.wasm",
  ).arrayBuffer(),
);
const result = core.open(
  {
    puzzle:
      "530070000600195000098000060800060003400803001700020006060000280000419005000080079",
  },
  "arcade",
  true,
);
if ("error" in result) throw new Error(result.error);
const game = result.game;
test("calendar dates ignore DST and leap-day boundaries, assignments survive changing pack", () => {
  const profile = initial(["fr", "de-AT", "en"]);
  expect(profile.settings.lang).toBe("de");
  expect(initial(["es"]).settings.lang).toBe("en");
  expect(
    dayNumber(new Date(2024, 2, 1)) - dayNumber(new Date(2024, 1, 28)),
  ).toBe(2);
  expect(
    dayNumber(new Date(2026, 2, 30)) - dayNumber(new Date(2026, 2, 29)),
  ).toBe(1);
  for (let day = 19000; day < 19010; day++) {
    const all = calendar(profile, day, pack);
    expect(new Set(Object.values(all).map((p) => p.puzzle)).size).toBe(15);
    expect(calendar(profile, day, [])).toEqual(all);
    for (const mode of dailyModes)
      for (let i = 0; i < 5; i++) expect(all[mode + i].level).toBe(i);
  }
});
test("results are idempotent and only count original day once per mode", () => {
  const profile = initial();
  for (const [day, level] of [
    [15, 0],
    [15, 1],
    [14, 0],
    [12, 0],
  ]) {
    const start = { ...game, level };
    begin(profile, start, day);
    const won = {
      ...start,
      grid: start.solution,
      status: "won" as const,
      seconds: 40,
      score: 105,
    };
    finish(profile, won, [0, 0, 1]);
    finish(profile, won, [0, 0, 1]);
  }
  expect(profile.learned.slice(0, 3)).toEqual([4, 4, 0]);
  expect(profile.stats.arcade0).toMatchObject({
    wins: 3,
    starts: 3,
    clean: 3,
    best: 40,
    top: 105,
  });
  expect(streak(profile, "arcade", 16)).toBe(2);
  expect(streak(profile, "arcade", 17)).toBe(0);
  expect(streak(profile, "classic", 15)).toBe(0);
  study(profile, 3, false);
  study(profile, 3, true);
  expect(profile.learned[3]).toBe(3);
  expect(newStats().wins).toBe(0);
});
test("atomic local snapshots reject a stale writer and preserve undo and completed rounds", async () => {
  const store = await Database.open("store-test");
  const profile = initial();
  begin(profile, game, 42);
  const edited = core.apply(game, { type: "note", cells: [40], digit: 5 }).game;
  profile.sessions[profile.active].game = edited;
  await store.write(profile);
  const another = await store.read(core.valid);
  expect(another?.sessions[profile.active].game).toEqual(edited);
  if (!another) throw Error();
  profile.settings.lang = "de";
  await store.write(profile);
  await expect(store.write(another)).rejects.toThrow("stale");
  expect((await store.read(core.valid))?.settings.lang).toBe("de");
  expect(() => restore({ ...profile, schema: 20 }, core.valid)).toThrow();
  const bad = structuredClone(profile);
  bad.sessions[bad.active].game = {} as Game;
  expect(() => restore(bad, core.valid)).toThrow();
  const old = { ...profile, schema: 0 };
  expect(restore(old, core.valid)?.schema).toBe(1);
  expect(old.schema).toBe(0);
});

test("restoring malformed counters, settings and session IDs never commits over the original", () => {
  const p = initial();
  begin(p, game, 42);
  const mutations = [
    (s: typeof p) => (s.settings.volume = 20),
    (s: typeof p) => (s.learned[0] = -1),
    (s: typeof p) => (s.sessions[s.active].credited = 12),
    (s: typeof p) => (s.sessions['wrong"'] = s.sessions[s.active]),
    (s: typeof p) => (s.stats.arcade0.clean = 7),
    (s: typeof p) =>
      (s.stock = [{ puzzle: "bad", level: 5, techniques: [31] }]),
  ];
  for (const change of mutations) {
    const draft = structuredClone(p);
    change(draft);
    expect(() => restore(draft, core.valid)).toThrow();
  }
  expect(restore(p, core.valid)).toEqual(p);
});
test("avoid repeating daily grids after a full pass through the pack", () => {
  const p = initial();
  const first = Object.values(calendar(p, 19000, pack)).map((p) => p.puzzle);
  const second = Object.values(calendar(p, 19064, pack)).map((p) => p.puzzle);
  expect(first.every((s) => !second.includes(s))).toBe(true);
  for (const puzzle of Object.values(calendar(p, 19064, pack))) {
    const result = core.open(puzzle, "classic", true);
    expect("error" in result).toBe(false);
  }
});
