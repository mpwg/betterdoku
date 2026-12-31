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
  type Profile,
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
  const { sound: _sound, ...settings } = old.settings;
  const upgraded = restore({ ...old, settings }, core.valid, core);
  expect(upgraded.schema).toBe(2);
  expect(upgraded.settings.sound).toBe(true);
  expect(upgraded.settings.lang).toBe("de");
  expect(old.schema).toBe(0);
});

function legacyProfile() {
  const profile = initial(["de"]);
  profile.schema = 1;
  begin(profile, {
    ...game,
    mode: "eternal",
    daily: false,
    round: 2,
    run_score: 5700,
  });
  const edited = core.apply(game, { type: "set", cells: [40], digit: 5 }).game;
  // The saved assignment uses a different level from today's rating.
  const assignment = { puzzle: game.puzzle, level: 2, techniques: [0] };
  begin(
    profile,
    { ...edited, ...assignment, mode: "assisted", score: 1500 },
    0,
  );
  const slots = calendar(profile, 0, pack);
  slots.assisted2 = assignment;
  profile.stock.push({ ...assignment });
  profile.days.assisted = [-2, -1];
  profile.learned[0] = 4;
  return JSON.parse(
    JSON.stringify(profile).replaceAll("assisted", "aided"),
  ) as Profile;
}

test("migrate the full daily assignment and stock on a copy before saving the upgraded profile", async () => {
  const store = await Database.open("schema-one");
  const old = legacyProfile();
  await store.write(old);
  const current = await store.read(core.valid, core);
  if (!current) throw Error("missing profile");
  expect(current.schema).toBe(2);
  expect(current.revision).toBe(old.revision);
  expect(current.active).toBe("0-assisted2");
  expect(current.days).toEqual({ assisted: [-2, -1], classic: [], arcade: [] });
  expect(current.stats.assisted2).toEqual(old.stats.aided2);
  expect(current.stats.aided2).toBeUndefined();
  expect(current.sessions[old.active]).toBeUndefined();
  expect(current.calendar[0].aided2).toBeUndefined();
  const allSingles = Array<number>(51).fill(0);
  const assignment = { puzzle: game.puzzle, level: 2, techniques: allSingles };
  expect(current.calendar[0].assisted2).toEqual(assignment);
  expect(current.stock).toEqual([assignment]);
  expect(current.sessions[current.active]).toEqual({
    ...old.sessions[old.active],
    game: {
      ...old.sessions[old.active].game,
      mode: "assisted",
      score: 1000,
      techniques: allSingles,
    },
  });
  const other = Object.keys(old.sessions).find((id) => id !== old.active)!;
  expect(current.sessions[other].game.run_score).toBe(5700);
  expect(current.sessions[other].game.techniques).toEqual(allSingles);
  expect(current.learned).toEqual(old.learned);
  // A read alone must leave the original record and its revision intact.
  await expect(store.read(core.valid)).rejects.toThrow();
  await store.write(current);
  expect(await store.read(core.valid)).toEqual(current);
});

test("completed rounds retain their credit and historical statistics when migrated", () => {
  const old = initial();
  old.schema = 1;
  const opened = core.open(
    { puzzle: "0" + game.solution.slice(1) },
    "classic",
    true,
  );
  if ("error" in opened) throw Error(opened.error);
  begin(old, opened.game, 42);
  const won = core.apply(opened.game, {
    type: "set",
    cells: [0],
    digit: Number(game.solution[0]),
  });
  finish(old, won.game, won.earned);
  const original = structuredClone(old);
  const migrated = restore(old, core.valid, core);
  expect(migrated.schema).toBe(2);
  finish(migrated, migrated.sessions[migrated.active].game, [0, 0]);
  expect(migrated.stats).toEqual(original.stats);
  expect(migrated.learned).toEqual(original.learned);
  expect(migrated.days).toEqual(original.days);
  expect(old).toEqual(original);
});

test("migrating a free game keeps its UUID and undo history", () => {
  const legacy = legacyProfile();
  const daily = legacy.sessions[legacy.active];
  const id = crypto.randomUUID();
  legacy.sessions[id] = { credited: 0, game: { ...daily.game, daily: false } };
  legacy.active = id;
  const migrated = restore(legacy, core.valid, core);
  expect(migrated.active).toBe(id);
  expect(migrated.sessions["0-assisted2"].day).toBe(0);
  const free = migrated.sessions[id].game;
  expect(free.mode).toBe("assisted");
  expect(core.apply(free, { type: "undo" }).game.grid).toBe(game.puzzle);
});

test("unique puzzles without a reproducible path retain their assignment with an empty trace", () => {
  const p = legacyProfile();
  const withoutPath = { ...core, rate: () => null };
  const migrated = restore(p, core.valid, withoutPath);
  expect(migrated.stock).toEqual([{ ...p.stock[0], techniques: [] }]);
  expect(migrated.calendar[0].assisted2).toEqual({
    ...p.calendar[0].aided2,
    techniques: [],
  });
  p.stock[0].puzzle = "0".repeat(81);
  expect(() => restore(p, core.valid, withoutPath)).toThrow();
});

test("a legacy upgrade rejects ambiguous names, collisions and corrupt data without mutating its input", () => {
  for (const damage of [
    (p: Profile) => Object.assign(p.days, { other: [] }),
    (p: Profile) => {
      p.days = {
        classic: [],
        arcade: [],
        custom: [],
      } as unknown as Profile["days"];
    },
    (p: Profile) => Object.assign(p.stats, { assisted2: newStats() }),
    (p: Profile) =>
      Object.assign(p.sessions, { "0-assisted2": p.sessions[p.active] }),
    (p: Profile) => Object.assign(p.calendar[0], { assisted2: p.stock[0] }),
    (p: Profile) => (p.sessions[p.active].game.notes = []),
    (p: Profile) => (p.stock[0].techniques = [31]),
    (p: Profile) => (p.schema = 77),
  ]) {
    const old = legacyProfile();
    damage(old);
    const original = structuredClone(old);
    expect(() => restore(old, core.valid, core)).toThrow();
    expect(old).toEqual(original);
  }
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
    (s: typeof p) => s.recent.push("bad"),
    (s: typeof p) =>
      Object.assign(s.calendar, { yesterday: calendar(s, 42, pack) }),
    (s: typeof p) => Object.assign(s.days, { unknown: [] }),
    (s: typeof p) => Object.assign(s.stats, { aided0: newStats() }),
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
