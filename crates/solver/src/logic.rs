// SPDX-License-Identifier: AGPL-3.0-or-later
// Modified Rust port of Kermalis/SudokuSolver, copyright (c) 2020 Kermalis.
// Upstream license: Zlib (see LICENSE-Kermalis.md). Changes: AGPL-3.0-or-later.
//! Modified Kermalis technique dispatcher. The Rust order follows the training menu.

use crate::{Analysis, Grid, Masks, Step, candidates, houses};

mod chains;
mod fish;
mod rectangles;
mod subsets;
mod wings;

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

const PEERS: [Cells; 81] = {
    let mut peers = [0; 81];
    let mut i = 0;
    while i < 81 {
        let [r, c, b] = houses(i);
        peers[i] = (HOUSE[r] | HOUSE[c] | HOUSE[b]) & !(1 << i);
        i += 1;
    }
    peers
};

fn common_peers(cells: Cells) -> Cells {
    indices(cells).fold(!0, |acc, i| acc & PEERS[i])
}

fn union(cells: Cells, masks: &Masks) -> u16 {
    indices(cells).fold(0, |acc, i| acc | masks[i])
}

// Only used on sets of at most nine elements. Enumerate sparse subsets
// directly, without allocating a dense list of candidate combinations.
fn subsets(options: Cells, size: u32) -> impl Iterator<Item = Cells> {
    let mut subset = 0u128;
    std::iter::from_fn(move || {
        while subset != options {
            subset = subset.wrapping_sub(options) & options;
            if subset.count_ones() == size {
                return Some(subset);
            }
        }
        None
    })
}

struct Board<'a> {
    givens: &'a Grid,
    grid: &'a Grid,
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
    fn new(givens: &'a Grid, grid: &'a Grid, masks: &'a Masks) -> Option<Self> {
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
        Some(Self {
            givens,
            grid,
            masks,
            positions,
        })
    }

    fn elimination(&self, tech: u8, pattern: Cells, targets: Cells, mask: u16) -> Option<Step> {
        let remove: Vec<_> = indices(targets)
            .flat_map(|i| crate::digits(self.masks[i] & mask).map(move |d| (i, d)))
            .collect();
        (!remove.is_empty()).then(|| Step {
            tech,
            cells: indices(pattern).collect(),
            place: None,
            remove,
        })
    }

    fn next(&self, max_level: u8) -> Option<Step> {
        let last = *[0, 4, 9, 15, 30].get(max_level as usize)?;
        (0..=last).find_map(|tech| self.checked_step(tech))
    }

    fn checked_step(&self, tech: u8) -> Option<Step> {
        let step = self.find(tech)?;
        if matches!(tech, 15 | 18..=20) && crate::count_solutions(self.givens) != 1 {
            return None;
        }
        Some(step)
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
            2 | 5 => self.tuple(tech, 2, false),
            3 | 4 => self.intersection(tech),
            6 | 7 => self.tuple(tech, 2, true),
            8 | 10 => self.tuple(tech, 3, false),
            11 | 12 => self.tuple(tech, 3, true),
            13 | 17 => self.tuple(tech, 4, tech == 17),
            14 | 16 => self.wing(tech),
            9 | 28 => self.fish(tech, 2),
            21 | 29 => self.fish(tech, 3),
            22 | 30 => self.fish(tech, 4),
            15 | 18..=20 => self.rectangle(tech),
            23..=27 => self.single_digit(tech),
            31 => self.xy_chain(),
            _ => None,
        }
    }
}

/// Validate original clues, placed values and confirmed candidate exclusions
/// before requesting a hint. Search provides a feasibility check only.
/// A solvable puzzle may still have no known deduction at the requested level.
pub fn analyze(givens: &Grid, grid: &Grid, masks: &Masks, max_level: u8) -> Analysis {
    let Some(board) = Board::new(givens, grid, masks) else {
        return Analysis::Contradiction;
    };
    if !crate::search::can_complete(grid, masks) {
        return Analysis::Contradiction;
    }
    if !grid.contains(&0) {
        return Analysis::Solved;
    }
    board
        .next(max_level)
        .map_or(Analysis::Stuck, Analysis::Step)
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
    Board::new(givens, grid, masks)?.next(max_level)
}

/// Test one technique independently of difficulty. All entries count as givens.
pub fn find_step(grid: &Grid, masks: &Masks, tech: u8) -> Option<Step> {
    find_step_with_givens(grid, grid, masks, tech)
}

/// Like [find_step], retaining original givens. The puzzle must be unique and
/// masks must contain only confirmed deductions, never unverified pencil marks.
pub fn find_step_with_givens(givens: &Grid, grid: &Grid, masks: &Masks, tech: u8) -> Option<Step> {
    Board::new(givens, grid, masks)?.checked_step(tech)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::ALL;

    #[test]
    fn rectangle_requires_two_boxes() {
        for (index, other, diagonal, should_match) in [
            (1, 9, 10, false),
            (3, 9, 12, true),
            (1, 27, 28, true),
            (3, 27, 30, false),
        ] {
            let mut masks = [ALL; 81];
            for i in [0, index, other] {
                masks[i] = 3;
            }
            masks[diagonal] = 7;
            let grid = [0; 81];
            let board = Board::new(&grid, &grid, &masks).unwrap();
            let step = board.find(18);
            assert_eq!(step.is_some(), should_match, "index {index}");
            if let Some(step) = step {
                assert_eq!(step.place, Some((diagonal, 3)));
            }
        }
    }

    #[test]
    fn pointing_rectangle_needs_a_common_extra_digit() {
        let grid = [0; 81];
        let mut masks = [ALL; 81];
        masks[0] = 3;
        masks[9] = 3;
        masks[3] = 7;
        masks[12] = 7;
        let board = Board::new(&grid, &grid, &masks).unwrap();
        let step = board.find(20).unwrap();
        assert_eq!(step.cells, [0, 3, 9, 12]);
        assert!(step.remove.contains(&(30, 3)));
        masks[12] = 11;
        assert!(Board::new(&grid, &grid, &masks).unwrap().find(20).is_none());
    }

    #[test]
    fn avoidable_rectangle_cannot_swap_a_clue() {
        let mut grid = [0; 81];
        grid[0] = 1;
        grid[3] = 2;
        grid[9] = 2;
        let mut masks = candidates(&grid);
        masks[12] = 5;
        let givens = [0; 81];
        let board = Board::new(&givens, &grid, &masks).unwrap();
        assert_eq!(board.find(15).unwrap().place, Some((12, 3)));
        assert!(Board::new(&grid, &grid, &masks).unwrap().find(15).is_none());
    }

    #[test]
    fn avoidable_rectangle_requires_equal_placed_diagonal() {
        let mut grid = [0; 81];
        grid[12] = 1;
        grid[3] = 2;
        grid[9] = 3;
        let masks = candidates(&grid);
        let givens = [0; 81];
        let board = Board::new(&givens, &grid, &masks).unwrap();
        assert!(board.find(15).is_none());
    }

    #[test]
    fn avoidable_rectangle_with_two_open_corners_uses_their_extra() {
        let givens = [0; 81];
        let mut grid = [0; 81];
        grid[0] = 1;
        grid[9] = 2;
        let mut masks = candidates(&grid);
        masks[3] = 6;
        masks[12] = 5;
        let step = Board::new(&givens, &grid, &masks)
            .unwrap()
            .find(15)
            .unwrap();
        assert_eq!(step.cells, [0, 3, 9, 12]);
        assert!(step.remove.contains(&(30, 3)));
        masks[12] = 9;
        assert!(
            Board::new(&givens, &grid, &masks)
                .unwrap()
                .find(15)
                .is_none()
        );
    }

    #[test]
    fn unique_rectangle_subsets_and_strong_links() {
        let grid = [0; 81];
        let mut masks = [ALL; 81];
        masks[0] = 3;
        masks[9] = 3;
        masks[3] = 7;
        masks[12] = 11;
        // Type 3. Candidate 3 or 4 must be in the roofs. Cell 30 takes the other.
        masks[30] = 12;
        let step = Board::new(&grid, &grid, &masks).unwrap().find(18).unwrap();
        assert_eq!(step.cells, [0, 3, 9, 12, 30]);
        assert_eq!(step.remove.len(), 12);
        assert!(step.remove.contains(&(21, 3)));
        assert!(step.remove.contains(&(21, 4)));
        // Type 4. Digit 1 occupies one roof and the other needs an extra.
        for i in (21..81).step_by(9) {
            masks[i] &= !1;
        }
        let step = Board::new(&grid, &grid, &masks).unwrap().find(18).unwrap();
        assert_eq!(step.cells, [0, 3, 9, 12]);
        assert_eq!(step.remove, [(3, 2), (12, 2)]);
    }

    #[test]
    fn three_roofs_or_diagonal_roofs() {
        let grid = [0; 81];
        let mut masks = [ALL; 81];
        masks[0] = 3;
        for i in [3, 9, 12] {
            masks[i] = 7;
        }
        // Type 5. All three roofs share the same extra digit.
        let step = Board::new(&grid, &grid, &masks).unwrap().find(20).unwrap();
        assert_eq!(step.remove, [(13, 3), (14, 3)]);
        // Type 6. The four closed links force digit 1 onto the pure diagonal.
        masks[12] = 3;
        for i in indices(
            (HOUSE[0] | HOUSE[1] | HOUSE[9] | HOUSE[12]) & !(1 << 0 | 1 << 3 | 1 << 9 | 1 << 12),
        ) {
            masks[i] &= !1;
        }
        let step = Board::new(&grid, &grid, &masks).unwrap().find(18).unwrap();
        assert_eq!(step.place, Some((0, 1)));
    }
}
