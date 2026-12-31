// SPDX-License-Identifier: AGPL-3.0-or-later
export type Mode = "classic" | "assisted" | "arcade" | "eternal" | "custom";
export type Tool = "set" | "note" | "accent" | "strike";
export interface Puzzle {
  puzzle: string;
  level: number;
  techniques: number[];
}
export interface Game extends Puzzle {
  mode: Mode;
  daily: boolean;
  grid: string;
  solution: string;
  status: "playing" | "lost" | "won";
  notes: number[];
  accents: number[];
  strikes: number[];
  seconds: number;
  hearts: number;
  hints: number;
  recovered: number;
  score: number;
  round: number;
  run_score: number;
  history: unknown[];
}
export interface Snapshot {
  game: Game;
  masks: number[];
  event: string;
  earned: number[];
}
export type Target = [number, number];
export interface Step {
  tech: number;
  place: Target | null;
  remove: Target[];
  cells: number[];
}
export interface Exercise {
  puzzle: string;
  grid: string;
  masks: number[];
  step: Step;
}
export type Action =
  | { type: Tool; cells: number[]; digit: number; auto?: boolean }
  | { type: "erase"; cells: number[] }
  | { type: "undo" | "recover" | "autonote" }
  | { type: "hint"; tech: number }
  | { type: "tick"; seconds: number }
  | ({ type: "next"; solution: string } & Puzzle);

interface Bridge extends WebAssembly.Exports {
  memory: WebAssembly.Memory;
  reserve: (length: number) => number;
  dispatch: () => number;
  output: () => number;
}
export async function init(binary?: ArrayBuffer) {
  const bytes =
    binary ??
    (await (
      await fetch(new URL("./core.wasm", import.meta.url))
    ).arrayBuffer());
  const { instance } = await WebAssembly.instantiate(bytes);
  const api = instance.exports as Bridge;
  const encoder = new TextEncoder(),
    decoder = new TextDecoder();
  function send<T>(request: object): T {
    const input = encoder.encode(JSON.stringify(request));
    const offset = api.reserve(input.length);
    new Uint8Array(api.memory.buffer, offset, input.length).set(input);
    const length = api.dispatch();
    return JSON.parse(
      decoder.decode(new Uint8Array(api.memory.buffer, api.output(), length)),
    );
  }
  return {
    rate: (puzzle: string) => send<Puzzle | null>({ op: "rate", puzzle }),
    regrade(game: Game) {
      const data = send<Game | { error: string }>({ op: "regrade", game });
      if ("error" in data) throw new Error(data.error);
      return data;
    },
    open: (puzzle: Puzzle | { puzzle: string }, mode: Mode, daily: boolean) =>
      send<Snapshot | { error: string }>({
        ...puzzle,
        op: "open",
        mode,
        daily,
      }),
    apply(game: Game, action: Action) {
      const result = send<Snapshot>({ op: "apply", game, action });
      if (!result.game) throw new Error("Invalid game state");
      return result;
    },
    valid: (game: unknown) =>
      send<{ valid?: boolean }>({ op: "check", game }).valid === true,
    hint: (game: Game) =>
      send<{ step?: Step | null; error?: string; cell?: number }>({
        op: "hint",
        game,
      }),
    exercise: (tech: number) => send<Exercise>({ op: "exercise", tech }),
    generate: (seed: number, level: number) =>
      send<Puzzle | null>({ op: "generate", seed, level }),
  };
}
export type Core = Awaited<ReturnType<typeof init>>;
