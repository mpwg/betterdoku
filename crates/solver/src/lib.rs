// SPDX-License-Identifier: AGPL-3.0-or-later
//! Native Sudoku deductions and independent solution counting.
//!
//! Modified port of Kermalis/SudokuSolver. See PORTING.md and LICENSE-Kermalis.md.
#![forbid(unsafe_code)]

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

#[derive(Debug, Clone, PartialEq, Eq, serde::Serialize)]
pub struct Step {
    pub tech: u8,
    pub cells: Vec<usize>,
    pub place: Option<(usize, u8)>,
    pub remove: Vec<(usize, u8)>,
}

mod logic;
pub use logic::{find_step, find_step_with_givens, next_step, next_step_with_givens};

/// A focused exercise, returned as original clues, current grid and live candidates.
pub fn exercise(tech: u8) -> (Grid, Grid, Masks) {
    let grid = [0; 81];
    let mut masks = candidates(&grid);
    match tech {
        0 => masks[0] = 1,
        1 => {
            for m in &mut masks[1..9] {
                *m &= !1;
            }
        }
        _ => {}
    }
    (grid, grid, masks)
}
