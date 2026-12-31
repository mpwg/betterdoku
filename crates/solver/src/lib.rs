// SPDX-License-Identifier: AGPL-3.0-or-later
// Modified Rust port of Kermalis/SudokuSolver, copyright (c) 2020 Kermalis.
// Upstream license: Zlib (see LICENSE-Kermalis.md). Changes: AGPL-3.0-or-later.
//! Native Sudoku deductions and independent solution counting.
//!
//! Modified port of Kermalis/SudokuSolver. See PORTING.md and LICENSE-Kermalis.md.
#![forbid(unsafe_code)]

mod exercises;
mod logic;
mod search;

pub use search::{candidates, count_solutions, solve};

/// Row-major digits. Zero denotes an empty cell.
pub type Grid = [u8; 81];
/// Remaining possibilities for each cell. Bit zero denotes digit one.
pub type Masks = [u16; 81];

const ALL: u16 = 0x1ff;

fn bit(digit: u8) -> u16 {
    1 << (digit - 1)
}

fn digits(mut mask: u16) -> impl Iterator<Item = u8> {
    std::iter::from_fn(move || {
        if mask == 0 {
            return None;
        }
        let digit = mask.trailing_zeros() as u8 + 1;
        mask &= mask - 1;
        Some(digit)
    })
}

const fn block(cell: usize) -> usize {
    cell / 27 * 3 + cell % 9 / 3
}

const fn houses(cell: usize) -> [usize; 3] {
    [cell / 9, 9 + cell % 9, 18 + block(cell)]
}

/// One logical deduction. The pattern is separate from the action.
/// Every step has exactly one placement or a nonempty elimination list.
#[derive(Debug, Clone, PartialEq, Eq, serde::Serialize)]
pub struct Step {
    /// Training ID 0 through 30. ID 31 is the optional XY-Chain.
    pub tech: u8,
    pub cells: Vec<usize>,
    pub place: Option<(usize, u8)>,
    pub remove: Vec<(usize, u8)>,
}

pub use exercises::exercise;
pub use logic::{analyze, find_step, find_step_with_givens, next_step, next_step_with_givens};

/// Checked result of a request for a logical deduction.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Analysis {
    Solved,
    Contradiction,
    Stuck,
    Step(Step),
}
