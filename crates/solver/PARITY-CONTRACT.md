<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# Solver parity contract

The deliverable is a standalone Rust library (whole-unit replacement).
The game, generator and application WebAssembly adapter use the same Rust
API. The library needs no language bridge, .NET runtime or browser.
The reference is
[Kermalis/SudokuSolver at 5f30aaa](https://github.com/Kermalis/SudokuSolver/tree/5f30aaa6da883b6a2aad02a754736a19df057f9d).
This is a modified port. The original [zlib/libpng notice](LICENSE-Kermalis.md)
is reproduced verbatim.

## Acceptance

1. Replay the eight public TestSolverTechniques cases. Each starting puzzle
   must have one solution, matching the reference's completed row-major grid.
   At the recorded pre-step state, invoking the named technique must reproduce
   the pattern and action. Compare **sets** of cells, placements and candidate
   removals. For actions that change a value, ignore automatic peer updates.
2. Use 81 row-major cells numbered 0 through 80. Empty cells contain 0,
   placed values are 1 through 9. Candidate bits 0 through 8 represent 1
   through 9. Counts saturate at two. Invalid digits, duplicates and
   unsatisfiable givens must fail, and the explanatory solver must distinguish
   a contradiction from a solved grid and from being stuck. Only confirmed
   candidate eliminations may be supplied. A unique solution of the original
   givens is required for deductions based on uniqueness.
3. For each of the 31 training entries, test the exact contributing cells and
   the exact conclusion on a BetterDoku case and test absence on a negative
   case. Verify competing technique priority separately. Every hint must
   preserve all correct values. Complete search must never supply a hint.
4. Run the corpus with `cargo test -p solver`. Report the number of cases
   compared and mismatches, distinguishing captured reference output from
   local test cases. The shipped tests use recorded data only.

## Defined differences

- A step contains one placement or one or more eliminations. A simultaneous
  batch may be split into constituent deductions, with the corresponding
  participating cells. A highlighted house segment includes only cells with
  the candidate. A tuple may be classified by whether it spans boxes.
- Multiple sound steps may exist. BetterDoku uses its versioned difficulty
  order, then deterministic local traversal. The first equivalent proof can
  differ when competing chains or patterns justify a conclusion.
- Disallow invalid rectangles that span one or four boxes or treat a given
  as a movable entry. Avoidable rectangles require original clue information.
  Never infer uniqueness from an intermediate grid alone.
- UI strings, events, cancellation, mutable snapshots and collection iteration
  order are outside the comparison. A stalled logical solve may be completed
  independently by the new solution counter. XY-Chain remains separate from
  training and grading.
