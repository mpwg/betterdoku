// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Core, Game, Mode, Puzzle } from "./core.ts";
const schema = 2;
export const dailyModes = ["classic", "assisted", "arcade"] as const;
export type Daily = (typeof dailyModes)[number];
export type Lang = "de" | "en";
export type Layout = "auto" | "row" | "block";
export function newStats() {
  return {
    starts: 0,
    wins: 0,
    clean: 0,
    best: null as number | null,
    top: null as number | null,
    streak: 0,
    longest: 0,
  };
}
export type Stats = ReturnType<typeof newStats>;
export interface Session {
  game: Game;
  day?: number;
  credited: number;
}
export function initial(languages: readonly string[] = []) {
  const lang =
    languages
      .map((l) => l.toLowerCase().split("-")[0])
      .find((s) => s === "de" || s === "en") ?? "en";
  return {
    schema,
    revision: 0,
    active: "",
    settings: {
      lang: lang as Lang,
      layout: "auto" as Layout,
      smart: true,
      focus: true,
      complete: true,
      autoNotes: false,
      autoBlock: false,
      switchTool: true,
      timer: true,
      sound: true,
      volume: 0.35,
    },
    sessions: {} as Record<string, Session>,
    calendar: {} as Record<number, Record<string, Puzzle>>,
    days: { classic: [], assisted: [], arcade: [] } as Record<Daily, number[]>,
    learned: new Array<number>(31).fill(0),
    stats: {} as Record<string, Stats>,
    arcade: 0,
    stock: [] as Puzzle[],
    recent: [] as string[],
  };
}
export type Profile = ReturnType<typeof initial>;
export function dayNumber(d = new Date()) {
  return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000;
}
// Every cycle uses a different bijection. A valid deduction path remains
// valid under a global relabeling, including uniqueness-based deductions.
function relabel(source: Puzzle, cycle: number): Puzzle {
  const remaining = Array.from("123456789");
  const map = ["0"];
  let rank = ((cycle % 362880) + 362880) % 362880;
  for (let n = 9; n > 0; n--) {
    map.push(remaining.splice(rank % n, 1)[0]);
    rank = Math.floor(rank / n);
  }
  return {
    ...source,
    puzzle: Array.from(source.puzzle, (d) => map[Number(d)]).join(""),
  };
}
export function calendar(profile: Profile, day: number, pack: Puzzle[]) {
  if (profile.calendar[day]) return profile.calendar[day];
  const slots: Record<string, Puzzle> = {};
  for (let level = 0; level < 5; level++) {
    const group = pack.filter((p) => p.level === level);
    if (group.length < 3) throw Error("Missing daily puzzles");
    dailyModes.forEach((mode, n) => {
      const index = day * 3 + n;
      const cycle = Math.floor(index / group.length);
      slots[mode + level] = relabel(group[index - cycle * group.length], cycle);
    });
  }
  profile.calendar[day] = slots;
  return slots;
}
export function streak(profile: Profile, mode: Daily, today: number) {
  const completed = new Set(profile.days[mode]);
  let cursor = completed.has(today) ? today : today - 1;
  const end = cursor;
  while (completed.has(cursor)) cursor--;
  return end - cursor;
}
export function study(profile: Profile, tech: number, helped: boolean) {
  if (!helped) profile.learned[tech] += 3;
}
export function dailyKey(mode: Mode, level: number, day: number) {
  return day + "-" + mode + level;
}
export function begin(p: Profile, g: Game, day?: number) {
  const id =
    day === undefined ? crypto.randomUUID() : dailyKey(g.mode, g.level, day);
  p.active = id;
  if (p.sessions[id]) return;
  p.sessions[id] = { game: g, day, credited: g.round - 1 };
  const stats = (p.stats[g.mode + g.level] ??= newStats());
  stats.starts++;
  p.recent = [g.puzzle, ...p.recent].slice(0, 200);
  for (const [key, s] of Object.entries(p.sessions)) {
    if (
      key !== id &&
      s.game.status !== "playing" &&
      !(s.game.mode === "eternal" && s.game.status === "won") &&
      (s.day === undefined || s.day < dayNumber() - 2)
    )
      delete p.sessions[key];
  }
}
export function finish(p: Profile, g: Game, earned: number[]) {
  const s = p.sessions[p.active];
  s.game = g;
  if (g.status === "playing" || g.round <= s.credited) return;
  s.credited = g.round;
  const stats = p.stats[g.mode + g.level];
  if (g.status === "lost") {
    stats.streak = 0;
    return;
  }
  for (const id of new Set(earned)) p.learned[id]++;
  stats.wins++;
  if (!g.hints && !g.recovered) stats.clean++;
  stats.streak = g.mode === "arcade" && !g.hearts ? 0 : stats.streak + 1;
  if (g.mode === "arcade" && !g.daily) p.arcade = g.hearts ? p.arcade + 1 : 0;
  stats.longest = Math.max(stats.longest, stats.streak);
  stats.best = Math.min(stats.best ?? Infinity, g.seconds);
  stats.top = Math.max(stats.top ?? -Infinity, g.score + g.run_score);
  if (s.day !== undefined) {
    const days = p.days[g.mode as Daily];
    if (!days.includes(s.day)) days.push(s.day);
  }
}
const count = (n: number) => Number.isSafeInteger(n) && n >= 0;
const isGrid = (grid: string) =>
  typeof grid === "string" && /^[0-9]{81}$/.test(grid);
const isPuzzle = (p: Puzzle) =>
  isGrid(p.puzzle) &&
  count(p.level) &&
  p.level <= 4 &&
  Array.isArray(p.techniques) &&
  p.techniques.every((t) => count(t) && t <= 30);
function isStats(s: Stats) {
  return (
    count(s.starts) &&
    count(s.clean) &&
    count(s.wins) &&
    s.clean <= s.wins &&
    s.wins <= s.starts &&
    count(s.streak) &&
    count(s.longest) &&
    s.streak <= s.longest &&
    s.longest <= s.wins &&
    (s.best === null || count(s.best)) &&
    (s.top === null || Number.isSafeInteger(s.top))
  );
}
function isSession(
  id: string,
  s: Session,
  p: Profile,
  valid: (g: Game) => boolean,
) {
  const g = s.game;
  return (
    valid(g) &&
    !!p.stats[g.mode + g.level] &&
    s.credited === (g.status === "playing" ? g.round - 1 : g.round) &&
    (g.daily
      ? Number.isSafeInteger(s.day) &&
        dailyModes.some((m) => m === g.mode) &&
        id === dailyKey(g.mode, g.level, s.day!)
      : s.day === undefined && /^[0-9a-f-]{36}$/.test(id))
  );
}
type Migration = Pick<Core, "regrade" | "rate"> & Partial<Pick<Core, "open">>;

function rename<T>(records: Record<string, T>, from: string, to: string) {
  if (from === to || !Object.hasOwn(records, from)) return;
  if (Object.hasOwn(records, to)) throw Error("corrupt");
  records[to] = records[from];
  delete records[from];
}

function migrate(p: Profile, core: Migration) {
  if (p.schema === 0) p.settings = { ...initial().settings, ...p.settings };

  // The third daily mode also names the free assisted game. Its former
  // identifier is shared across calendar slots, sessions and statistics.
  const keys = Object.keys(p.days).filter(
    (k) => k !== "classic" && k !== "arcade",
  );
  const previous = keys[0];
  if (
    keys.length !== 1 ||
    !/^[a-z][a-z0-9]{0,30}$/.test(previous) ||
    ["custom", "eternal", "constructor", "prototype"].includes(previous) ||
    !Object.hasOwn(p.sessions, p.active)
  )
    throw Error("corrupt");
  rename(p.days, previous, "assisted");
  for (let level = 0; level < 5; level++) {
    rename(p.stats, previous + level, "assisted" + level);
    for (const slots of Object.values(p.calendar)) {
      rename(slots, previous + level, "assisted" + level);
    }
  }
  for (const [id, session] of Object.entries(p.sessions)) {
    const game = session.game;
    if (!isPuzzle(game)) throw Error("corrupt");
    if (game.mode === previous) {
      if (game.daily) {
        if (id !== session.day + "-" + previous + game.level)
          throw Error("corrupt");
        const key = dailyKey("assisted", game.level, session.day!);
        rename(p.sessions, id, key);
        if (p.active === id) p.active = key;
      }
      game.mode = "assisted";
    }
    // Keep credited rounds, previous run totals and historical records intact.
    const updated = core.regrade(game);
    game.techniques = updated.techniques;
    game.score = updated.score;
  }
  function rerate(puzzle: Puzzle) {
    if (!isPuzzle(puzzle)) throw Error("corrupt");
    const rated = core.rate(puzzle.puzzle);
    // A relabeled assignment can remain unique even if no path is found.
    if (!rated && core.open && "error" in core.open(puzzle, "classic", false))
      throw Error("corrupt");
    puzzle.techniques = rated?.techniques ?? [];
  }
  for (const puzzle of p.stock) rerate(puzzle);
  for (const slots of Object.values(p.calendar)) {
    for (const puzzle of Object.values(slots)) rerate(puzzle);
  }
  p.schema = schema;
}

export function restore(
  raw: unknown,
  valid: (g: Game) => boolean,
  core?: Migration,
): Profile {
  const p = structuredClone(raw) as Profile;
  if (p.schema === 0 || p.schema === 1) {
    if (!core) throw Error("corrupt");
    migrate(p, core);
  }
  if (
    p.schema !== schema ||
    !count(p.revision) ||
    !count(p.arcade) ||
    !Number.isFinite(p.settings.volume) ||
    p.settings.volume < 0 ||
    p.settings.volume > 1 ||
    !Object.entries(initial().settings).every(
      ([k, v]) =>
        typeof p.settings[k as keyof Profile["settings"]] === typeof v,
    ) ||
    !["de", "en"].includes(p.settings.lang) ||
    !["row", "block", "auto"].includes(p.settings.layout) ||
    !Array.isArray(p.learned) ||
    p.learned.length !== 31 ||
    !p.learned.every(count) ||
    !Object.hasOwn(p.sessions, p.active) ||
    !Object.entries(p.stats).every(
      ([key, stats]) =>
        /^(classic|assisted|arcade|eternal|custom)[0-4]$/.test(key) &&
        isStats(stats),
    ) ||
    !Object.entries(p.sessions).every(([id, s]) =>
      isSession(id, s, p, valid),
    ) ||
    !Array.isArray(p.stock) ||
    !p.stock.every(isPuzzle) ||
    !Array.isArray(p.recent) ||
    !p.recent.every(isGrid) ||
    !p.calendar ||
    Object.getPrototypeOf(p.calendar) !== Object.prototype ||
    !Object.entries(p.calendar).every(
      ([day, slots]) =>
        Number.isSafeInteger(Number(day)) &&
        String(Number(day)) === day &&
        Object.keys(slots).length === 15 &&
        dailyModes.every((mode) =>
          [0, 1, 2, 3, 4].every(
            (n) => isPuzzle(slots[mode + n]) && slots[mode + n].level === n,
          ),
        ),
    ) ||
    Object.keys(p.days).length !== dailyModes.length ||
    dailyModes.some(
      (m) =>
        !Array.isArray(p.days[m]) || !p.days[m].every(Number.isSafeInteger),
    )
  )
    throw Error("corrupt");
  return p;
}

// All records affected by a finish share a revision and a single read/write transaction.
export class Database {
  private constructor(private db: IDBDatabase) {}
  static open(name = "betterdoku") {
    return new Promise<Database>((resolve, reject) => {
      const request = indexedDB.open(name, 1);
      request.onupgradeneeded = () =>
        request.result.createObjectStore("profiles");
      request.onsuccess = () => {
        request.result.onversionchange = () => request.result.close();
        resolve(new Database(request.result));
      };
      request.onerror = () => reject(request.error);
      request.onblocked = () => reject(Error("blocked"));
    });
  }
  async read(valid: (g: Game) => boolean, core?: Migration) {
    const raw = await new Promise<unknown>((resolve, reject) => {
      const req = this.db
        .transaction("profiles")
        .objectStore("profiles")
        .get("local");
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return raw === undefined ? undefined : restore(raw, valid, core);
  }
  write(p: Profile) {
    const snapshot = structuredClone(p);
    return new Promise<void>((resolve, reject) => {
      const tx = this.db.transaction("profiles", "readwrite");
      const store = tx.objectStore("profiles");
      const req = store.get("local");
      let stale = false;
      req.onsuccess = () => {
        if ((req.result?.revision ?? 0) !== snapshot.revision) {
          stale = true;
          tx.abort();
          return;
        }
        snapshot.revision++;
        store.put(snapshot, "local");
      };
      tx.oncomplete = () => {
        p.revision = snapshot.revision;
        resolve();
      };
      tx.onabort = () => reject(stale ? Error("stale") : tx.error);
    });
  }
}
