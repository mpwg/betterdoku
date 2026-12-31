// SPDX-License-Identifier: AGPL-3.0-or-later
//! Modified Kermalis technique dispatcher. The Rust order follows the training menu.

use crate::{Grid, Masks, Step, candidates, houses};

type Cells = u128;
const HOUSE: [Cells; 27] = {
    let mut result = [0; 27];
    let mut i = 0;
    while i < 81 {
        let [r, c, b] = houses(i);
        result[r] |= 1 << i;
        result[c] |= 1 << i;
        result[b] |= 1 << i;
        i += 1;
    }
    result
};

fn indices(mut cells: Cells) -> impl Iterator<Item = usize> {
    std::iter::from_fn(move || {
        if cells == 0 {
            return None;
        }
        let i = cells.trailing_zeros() as usize;
        cells &= cells - 1;
        Some(i)
    })
}

struct Board<'a> {
    masks: &'a Masks,
    positions: [Cells; 9],
}

impl Step {
    fn placement(tech: u8, cell: usize, digit: u8) -> Self {
        Self {
            tech,
            cells: vec![cell],
            place: Some((cell, digit)),
            remove: vec![],
        }
    }
}

impl<'a> Board<'a> {
    fn new(givens: &Grid, grid: &Grid, masks: &'a Masks) -> Option<Self> {
        let legal = candidates(grid);
        let mut positions = [0; 9];
        for i in 0..81 {
            let m = masks[i];
            if givens[i] != 0 && givens[i] != grid[i]
                || m & !legal[i] != 0
                || m == 0 && grid[i] == 0
            {
                return None;
            }
            for digit in crate::digits(m) {
                positions[digit as usize - 1] |= 1 << i;
            }
        }
        Some(Self { masks, positions })
    }

    fn find(&self, tech: u8) -> Option<Step> {
        match tech {
            0 => self
                .masks
                .iter()
                .enumerate()
                .find(|(_, m)| m.count_ones() == 1)
                .map(|(i, m)| Step::placement(0, i, m.trailing_zeros() as u8 + 1)),
            1 => {
                for house in HOUSE {
                    for (d, &positions) in self.positions.iter().enumerate() {
                        let found = positions & house;
                        if found.count_ones() == 1 {
                            return Some(Step::placement(1, indices(found).next()?, d as u8 + 1));
                        }
                    }
                }
                None
            }
            _ => None,
        }
    }
}

/// The first deduction permitted at this difficulty, treating all entries as givens.
/// Supply only confirmed candidate masks and puzzles already checked for uniqueness.
pub fn next_step(grid: &Grid, masks: &Masks, max_level: u8) -> Option<Step> {
    next_step_with_givens(grid, grid, masks, max_level)
}

/// Like [next_step], retaining the original givens for avoidable rectangles.
pub fn next_step_with_givens(
    givens: &Grid,
    grid: &Grid,
    masks: &Masks,
    max_level: u8,
) -> Option<Step> {
    let last = *[0, 4, 9, 15, 30].get(max_level as usize)?;
    let board = Board::new(givens, grid, masks)?;
    (0..=last).find_map(|tech| board.find(tech))
}

/// Test one technique independently of difficulty. All entries count as givens.
pub fn find_step(grid: &Grid, masks: &Masks, tech: u8) -> Option<Step> {
    find_step_with_givens(grid, grid, masks, tech)
}

/// Like [find_step], retaining original givens. The puzzle must be unique and
/// masks must contain only confirmed deductions, never unverified pencil marks.
pub fn find_step_with_givens(givens: &Grid, grid: &Grid, masks: &Masks, tech: u8) -> Option<Step> {
    Board::new(givens, grid, masks)?.find(tech)
}
