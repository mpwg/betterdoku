<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# Solver port and verification

The [parity contract](PARITY-CONTRACT.md) defines the comparison. This is a
modified Rust port of [Kermalis/SudokuSolver, commit 5f30aaa](https://github.com/Kermalis/SudokuSolver/tree/5f30aaa6da883b6a2aad02a754736a19df057f9d).
Copyright (c) 2020 Kermalis. See the [unmodified zlib/libpng notice](LICENSE-Kermalis.md)
and [licensing notes](README.md).

## Results

| Comparison | Inputs | Differences |
| --- | ---: | ---: |
| Public puzzles, completed grid from independent Rust search | 8 | 0 |
| First recorded use of each named technique, normalized pattern and action | 8 | 0 |
| Public puzzles, logical completion with optional XY-Chain | 8 | 0 |
| BetterDoku exercises, exact expected pattern and action | 31 | 0 |
| The same states after that action, no further step of that technique | 31 | 0 |
| Native Rust against WebAssembly, eight reference states plus 31 exercises | 39 | 0 |

All eight upstream xUnit tests **ran** with .NET SDK 8.0.134 in a temporary
checkout at the pinned revision. All eight passed. No upstream case was
inferred from a test name alone. An external capture program passed the
same rows to `Puzzle.Parse`, called `Solver.TrySolve` and inspected
`Solver.Actions`. It recorded the first action whose name matches each
test's requested technique. Neither the checkout nor the capture program
is required for replay.

Each non-comment row of [reference.txt](tests/reference.txt) has eight
pipe-delimited fields. They are the action name, initial grid, solution,
pre-action grid, pre-action masks, highlighted cells, placements and removed
candidates. Masks use three hexadecimal characters per cell. A change such
as `17.4` means digit four in cell 17. The last two columns come from the
difference between the pre-action and post-action snapshots. Highlights
combine both source groups, including the inner cells of an XY-Chain.

Two normalizations affect the recorded data. Pointing Tuple highlights an
entire three-cell segment upstream. The Rust step includes the two cells
that actually contain the eliminated 8. Hidden Rectangle places a 4 and
automatically updates candidates. Its Rust action reports the placement
alone. Both raw effects are preserved in the fixture. The tests compare
sets in sorted order. The reference data is confined to tests and the
comparison example.

## Algorithm mapping and technique order v1

The solver tries IDs in ascending order. The last allowed ID at each
difficulty from 0 to 4 is 0, 4, 9, 15 or 30 respectively. ID 31 is
available only by explicit request. When changing this order, version the
rating rules and check existing puzzle ratings and exercise paths.

| ID | Technique | Upstream item or origin | Rust implementation |
| --- | --- | --- | --- |
| 0 | Naked Single | Solver.CheckForNakedSinglesOrCompletion | logic.rs |
| 1 | Hidden Single | HiddenSingle | logic.rs |
| 2, 5 | Naked Pair, within a box or split | NakedTuple | logic/subsets.rs |
| 3 | Locked Candidate | LockedCandidate | logic/subsets.rs |
| 4 | Pointing Tuple | PointingTuple | logic/subsets.rs |
| 6, 7 | Hidden Pair, within a box or split | HiddenTuple | logic/subsets.rs |
| 8, 10 | Naked Triple, within a box or split | NakedTuple | logic/subsets.rs |
| 9, 21, 22 | X-Wing, Swordfish, Jellyfish | Fish | logic/fish.rs |
| 11, 12 | Hidden Triple, within a box or split | HiddenTuple | logic/subsets.rs |
| 13, 17 | Naked and Hidden Quadruple | NakedTuple, HiddenTuple | logic/subsets.rs |
| 14, 16 | Y-Wing and XYZ-Wing | YWing, XYZWing | logic/wings.rs |
| 15 | Avoidable Rectangle | AvoidableRectangle types 1 and 2 | logic/rectangles.rs |
| 18 | Unique Rectangle | UniqueRectangle types 1, 3, 4 and 6 | logic/rectangles.rs |
| 19 | Hidden Rectangle | HiddenRectangle | logic/rectangles.rs |
| 20 | Pointing Rectangle | BetterDoku classification of UniqueRectangle types 2 and 5 | logic/rectangles.rs |
| 23, 24, 25 | Skyscraper, Two String Kite, Empty Rectangle | BetterDoku | logic/chains.rs |
| 26, 27 | Color Chain, Color Contradiction | BetterDoku | logic/chains.rs |
| 28, 29, 30 | Finned X-Wing, Swordfish, Jellyfish | BetterDoku | logic/fish.rs |
| 31 | XY-Chain | XYChain | logic/wings.rs |

The public tests HiddenRectangle, HiddenQuadruple, HiddenTriple, Jellyfish,
NakedTriple, PointingTuple, XYChain and YWing correspond to the same names
in snake case in [parity.rs](tests/parity.rs). The other techniques have
local synthetic or generated cases. Upstream does not define a separate
Pointing Rectangle. Its types 2 and 5 share one extra digit among the
expanded corners. One of those corners must contain it, so cells that see
all of them cannot contain it. This mapping is a BetterDoku decision.

## Boundaries and changes

- `Grid` and `Masks` replace mutable Puzzle, Cell and Candidates instances.
  Rows, columns, boxes and visibility are represented as sets of cells.
  `Step` replaces a translated action log. The host applies the placement
  or removals. Naked singles follow row-major cell order. XY-Chain retains
  the upstream column-major start and interleaved neighbor traversal.
- `search.rs` adds independent solution counting capped at two and a
  feasibility check using the current masks. `analyze` distinguishes a
  solved grid, a contradiction, a known deduction and a stalled puzzle.
  The lighter `next_step_with_givens` and `find_step_with_givens` expect
  a checked grid and proven exclusions. Neither takes raw pencil marks.
  Search cannot construct a step.
- Only a two-box rectangle without original clues can support a swap.
  Every public rectangle step checks uniqueness against the original
  clues. Pass these separately for Avoidable Rectangle. The shorter
  functions treat all placed digits as fixed. Type 6 returns one forced
  placement per call. Strong links use the actual shared house.
- A single confined digit is handled as a single before considering tuples.
  Basic fish require at least two positions per participating line and
  cover. Sparse fish are allowed. A fin must be confined to a single base
  line and box. Coloring considers each connected component separately.
- [The exercises](src/exercises.rs) are original positions produced by
  BetterDoku's level-4 clue removal. Each stores the seed, number of
  deductions, givens, current grid and any reduced masks.
  [Exercise tests](tests/exercises.rs) reach every position from its
  givens, check the solution count, verify every placement and removal,
  test the preceding difficulty where applicable, then test the immediate
  post-action state. Eight nontrivial digit rotations per exercise check
  another 248 targets.

## Reproduction and limits

Run these commands at the repository root with Rust 1.101.0, the
`wasm32-unknown-unknown` target and Bun 1.5.0. The comparison builds both
release examples, captures the grid, masks, direct step, checked analysis,
solution count and solution, and compares each complete record.

```sh
cargo build --locked -p solver --all-targets --all-features
cargo test --locked -p solver --all-features
cargo clippy --locked -p solver --all-targets --all-features -- -D warnings
cargo fmt -p solver --check
mise exec -- bun test ./crates/solver/tests/platform.test.ts
cargo package --locked -p solver
```

All commands passed. The two license texts are present in the Cargo package.
The archived Kermalis notice matched the original byte for byte. Its SHA-256
is `8d4031fec7b270e2f6b1f6f351f47d18ad93c73199ec848b3ccbf32e8a5dab62`.

The differential comparison covers the eight available upstream technique
tests. It does not compare the order of every intermediate action, every
possible simultaneous pattern, upstream UI logs, cancellation or malformed
text parsing. Invalid grids and candidate contradictions are checked in
Rust. A logical solver can stall on a unique puzzle. The WebAssembly
comparison runs under Bun and makes no claim about physical devices.
