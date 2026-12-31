<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# BetterDoku credits

BetterDoku's original contributions are licensed under AGPL-3.0-or-later. See LICENSE. The following upstream works retain their respective licenses.

## Sudoku solver

This is a **modified Rust port** of parts of [Kermalis/SudokuSolver](https://github.com/Kermalis/SudokuSolver/tree/5f30aaa6da883b6a2aad02a754736a19df057f9d). Copyright (c) 2020 Kermalis. The original code and reference cases are covered by the zlib/libpng license (SPDX Zlib). The complete, unmodified notice accompanies the source in `crates/solver/LICENSE-Kermalis.md` and the browser build in `LICENSE-Kermalis.md`. Retain that notice in any source redistribution.

BetterDoku changes the data representation, deduction order and step output, separates solution counting from logical hints and adds techniques and training exercises. The port and additional material are maintained independently of Kermalis.

## Typeface

Inter, copyright 2020 The Inter Project Authors, is distributed with the SIL Open Font License 1.1 in assets/INTER-OFL.txt. The Latin variable font is from @fontsource-variable/inter.

## WebAssembly runtime dependencies

The binary uses serde, serde_core, serde_json, itoa, memchr and zmij. Their MIT license texts are in `assets/rust-notices.txt`. Run `bun scripts/notices.ts` after updating Cargo.lock.
