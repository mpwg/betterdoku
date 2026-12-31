// SPDX-License-Identifier: AGPL-3.0-or-later
// Reference cases from Kermalis/SudokuSolver, copyright (c) 2020 Kermalis.
// Upstream license: Zlib (see LICENSE-Kermalis.md). Changes: AGPL-3.0-or-later.
import { expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";

const root = resolve(import.meta.dir, "../../..");
const target = "wasm32-unknown-unknown";
const example = "solver_cases";

function cargo(command: string, ...args: string[]) {
  return execFileSync(
    "cargo",
    [
      command,
      "--locked",
      "--release",
      "-p",
      "solver",
      "--example",
      example,
      ...args,
    ],
    { cwd: root, encoding: "utf8" },
  );
}

test("eight reference cases and all 31 exercises agree on native Rust and Wasm", async () => {
  cargo("build", "--target", target);
  const native = cargo("run").trimEnd().split("\n");
  expect(native).toHaveLength(39);
  const binary = resolve(
    root,
    process.env.CARGO_TARGET_DIR ?? "target",
    target,
    "release",
    "examples",
    example + ".wasm",
  );
  const { instance } = await WebAssembly.instantiate(
    await Bun.file(binary).arrayBuffer(),
  );
  const wasm = instance.exports as {
    memory: WebAssembly.Memory;
    cases_ptr(): number;
    cases_len(): number;
  };
  const offset = wasm.cases_ptr();
  const length = wasm.cases_len();
  const bytes = new Uint8Array(wasm.memory.buffer, offset, length);
  const actual = new TextDecoder().decode(bytes).trimEnd().split("\n");
  expect(actual).toHaveLength(native.length);
  for (const [i, line] of native.entries()) expect(actual[i]).toBe(line);
}, 120_000);
