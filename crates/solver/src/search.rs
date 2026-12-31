// SPDX-License-Identifier: AGPL-3.0-or-later
//! Search is deliberately independent of the explanatory solver.

use crate::{ALL, Grid, Masks, bit, digits, houses};

#[derive(Default)]
struct Occupancy([u16; 27]);

impl Occupancy {
    fn new(grid: &Grid) -> Option<Self> {
        let mut occupied = Self::default();
        for (i, &digit) in grid.iter().enumerate() {
            if digit != 0 {
                if digit > 9 || occupied.free(i) & bit(digit) == 0 {
                    return None;
                }
                occupied.toggle(i, digit);
            }
        }
        Some(occupied)
    }

    fn toggle(&mut self, cell: usize, digit: u8) {
        for h in houses(cell) {
            self.0[h] ^= bit(digit);
        }
    }

    fn free(&self, cell: usize) -> u16 {
        let [r, c, b] = houses(cell);
        ALL & !(self.0[r] | self.0[c] | self.0[b])
    }

    fn visit(&mut self, grid: &mut Grid, limit: u8, first: &mut Option<Grid>) -> u8 {
        // Try the most constrained cell first. Restoring each house makes the
        // next branch independent, including when we hit the solution cap.
        let mut next = None;
        let mut fewest = 10;
        for (i, &value) in grid.iter().enumerate() {
            if value != 0 {
                continue;
            }
            let mask = self.free(i);
            let count = mask.count_ones();
            if count == 0 {
                return 0;
            }
            if count < fewest {
                next = Some((i, mask));
                fewest = count;
                if count == 1 {
                    break;
                }
            }
        }
        let Some((cell, mask)) = next else {
            first.get_or_insert(*grid);
            return 1;
        };
        let mut count = 0;
        for digit in digits(mask) {
            grid[cell] = digit;
            self.toggle(cell, digit);
            count += self.visit(grid, limit - count, first);
            self.toggle(cell, digit);
            grid[cell] = 0;
            if count == limit {
                break;
            }
        }
        count
    }
}

/// All legal candidates before any logical eliminations. Placed cells
/// have no candidates. An invalid starting grid returns all zeroes.
pub fn candidates(grid: &Grid) -> Masks {
    let Some(occupied) = Occupancy::new(grid) else {
        return [0; 81];
    };
    std::array::from_fn(|i| if grid[i] == 0 { occupied.free(i) } else { 0 })
}

/// Returns one completion, or `None` if the puzzle is invalid or impossible.
pub fn solve(grid: &Grid) -> Option<Grid> {
    let mut first = None;
    Occupancy::new(grid)?.visit(&mut grid.to_owned(), 1, &mut first);
    first
}

/// Zero for an impossible puzzle, one for a unique puzzle, two for multiple solutions.
pub fn count_solutions(grid: &Grid) -> u8 {
    Occupancy::new(grid).map_or(0, |mut board| {
        board.visit(&mut grid.to_owned(), 2, &mut None)
    })
}
