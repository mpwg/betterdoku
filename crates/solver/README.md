<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# BetterDoku solver

This library is a **modified Rust port** of
[Kermalis/SudokuSolver](https://github.com/Kermalis/SudokuSolver/tree/5f30aaa6da883b6a2aad02a754736a19df057f9d).
Kermalis wrote the original solver, copyright (c) 2020 Kermalis.
Its zlib/libpng license (SPDX `Zlib`) and original copyright notice are
reproduced unchanged in [LICENSE-Kermalis.md](LICENSE-Kermalis.md).

BetterDoku's modifications and new code are licensed under
[AGPL-3.0-or-later](LICENSE). The package metadata records both licenses.
Keep the upstream notice intact when redistributing the sources.

The port uses Rust arrays and bit sets, returns structured steps, checks
uniqueness before rectangle deductions and adds independent solution counting.
BetterDoku splits particular tuple and rectangle variants for training, adds
single-digit chains, coloring and finned fish, and supplies its own exercises.
The eight captured upstream cases are test data only.

See [PORTING.md](PORTING.md) for the item mapping and measured comparisons,
and [PARITY-CONTRACT.md](PARITY-CONTRACT.md) for the acceptance criteria.
