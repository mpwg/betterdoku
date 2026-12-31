// SPDX-License-Identifier: AGPL-3.0-or-later
// Modified Rust port of Kermalis/SudokuSolver, copyright (c) 2020 Kermalis.
// Upstream license: Zlib (see LICENSE-Kermalis.md). Changes: AGPL-3.0-or-later.
//! Modified Kermalis unique, hidden and avoidable rectangles.
//! In exactly two boxes, an alternating pair of digits can be swapped
//! without changing any house. A unique puzzle cannot finish this way.

use super::{Board, Cells, HOUSE, Step, common_peers, indices, union};
use crate::{bit, digits, houses};

fn corners() -> impl Iterator<Item = [usize; 4]> {
    (0..8).flat_map(|x| {
        (x + 1..9).flat_map(move |y| {
            (0..8).flat_map(move |r| {
                (r + 1..9)
                    .filter(move |s| (x / 3 == y / 3) != (r / 3 == s / 3))
                    .map(move |s| [9 * r + x, 9 * s + x, 9 * r + y, 9 * s + y])
            })
        })
    })
}

impl Board<'_> {
    pub(super) fn rectangle(&self, tech: u8) -> Option<Step> {
        for cells in corners() {
            if cells.iter().any(|&i| self.givens[i] != 0) {
                continue;
            }
            let pattern = cells.iter().fold(0, |p, &i| p | 1 << i);
            if tech == 15 {
                if let Some(step) = self.avoidable(pattern, cells) {
                    return Some(step);
                }
                continue;
            }
            // At least one corner must contain exactly the common pair.
            let pair = cells.iter().fold(u16::MAX, |m, &i| m & self.masks[i]);
            if pair.count_ones() != 2 {
                continue;
            }
            let roofs = cells
                .iter()
                .filter(|&&i| self.masks[i] != pair)
                .fold(0u128, |m, &i| m | 1 << i);
            if roofs == 0 || roofs == pattern {
                continue;
            }
            let step = match tech {
                18 => self.unique(pattern, roofs, pair),
                19 => self.hidden(pattern, roofs, cells, pair),
                // Types 2 and 5. At least one extra must be true. When
                // all roofs share one extra, remove it from common peers.
                20 if roofs.count_ones() >= 2 => {
                    let extra = union(roofs, self.masks) & !pair;
                    if extra.count_ones() != 1 {
                        continue;
                    }
                    self.elimination(20, pattern, common_peers(roofs), extra)
                }
                _ => None,
            };
            if step.is_some() {
                return step;
            }
        }
        None
    }

    fn force_or_remove(
        &self,
        tech: u8,
        pattern: Cells,
        cell: usize,
        forbidden: u16,
    ) -> Option<Step> {
        let remaining = self.masks[cell] & !forbidden;
        if remaining.count_ones() == 1 {
            return Some(Step {
                tech,
                cells: indices(pattern).collect(),
                place: Some((cell, digits(remaining).next()?)),
                remove: vec![],
            });
        }
        self.elimination(tech, pattern, 1 << cell, forbidden)
    }

    fn hidden(&self, pattern: Cells, roofs: Cells, cells: [usize; 4], pair: u16) -> Option<Step> {
        if roofs.count_ones() < 2 {
            return None;
        }
        for (k, &i) in cells.iter().enumerate() {
            if self.masks[i] != pair {
                continue;
            }
            let opposite = cells[3 - k];
            let [r, c, _] = houses(opposite);
            for digit in digits(pair) {
                // Both strong links meet diagonally opposite a pure pair.
                let places = self.positions[digit as usize - 1];
                if places & (HOUSE[r] | HOUSE[c]) & !pattern == 0 {
                    return self.force_or_remove(19, pattern, opposite, pair ^ bit(digit));
                }
            }
        }
        None
    }

    fn unique(&self, pattern: Cells, roofs: Cells, pair: u16) -> Option<Step> {
        let a = roofs.trailing_zeros() as usize;
        if roofs.count_ones() == 1 {
            // Type 1. The sole roof must use a non-pair digit.
            return self.force_or_remove(18, pattern, a, pair);
        }
        if roofs.count_ones() != 2 {
            return None;
        }
        let extras = union(roofs, self.masks) & !pair;
        for h in houses(a) {
            let house = HOUSE[h];
            if roofs & !house != 0 {
                continue;
            }
            // Type 4. A conjugate link fixes one pair digit in these roofs.
            for digit in digits(pair) {
                if self.positions[digit as usize - 1] & house == roofs {
                    return self.elimination(18, pattern, roofs, pair ^ bit(digit));
                }
            }
            // Type 3. Treat the two roofs as one virtual member of a
            // naked tuple, since together they must supply an extra digit.
            if !(2..=4).contains(&extras.count_ones()) {
                continue;
            }
            let members = indices(house & !pattern)
                .filter(|&i| self.masks[i] != 0 && self.masks[i] & !extras == 0)
                .fold(0u128, |set, i| set | 1 << i);
            if members.count_ones() + 1 == extras.count_ones()
                && let Some(step) =
                    self.elimination(18, pattern | members, common_peers(roofs | members), extras)
            {
                return Some(step);
            }
        }
        // Type 6. A digit confined to both rows and columns must use
        // the two diagonal pure cells, otherwise the rectangle could swap.
        if super::PEERS[a] & roofs == 0 {
            let lines = indices(pattern).fold(0, |set, i| set | HOUSE[i / 9] | HOUSE[9 + i % 9]);
            for digit in digits(pair) {
                if self.positions[digit as usize - 1] & lines == pattern {
                    let pure = (pattern ^ roofs).trailing_zeros() as usize;
                    return self.force_or_remove(18, pattern, pure, pair ^ bit(digit));
                }
            }
        }
        None
    }

    fn avoidable(&self, pattern: Cells, cells: [usize; 4]) -> Option<Step> {
        let filled = cells
            .iter()
            .filter(|&&i| self.grid[i] != 0)
            .fold(0u128, |set, &i| set | 1 << i);
        if !(2..=3).contains(&filled.count_ones()) {
            return None;
        }
        let open = pattern ^ filled;
        let mut extra = 0;
        for (k, &i) in cells.iter().enumerate() {
            let opposite = cells[3 - k];
            if self.grid[i] != 0 {
                continue;
            }
            let d = self.grid[opposite];
            if d == 0 || self.masks[i] & bit(d) == 0 {
                return None;
            }
            if open.count_ones() == 1 {
                if self.grid[cells[k ^ 1]] != self.grid[cells[k ^ 2]] {
                    return None;
                }
                return self.force_or_remove(15, pattern, i, bit(d));
            }
            if self.masks[i].count_ones() != 2 {
                return None;
            }
            extra |= self.masks[i] ^ bit(d);
        }
        if extra.count_ones() != 1 {
            return None;
        }
        self.elimination(15, pattern, common_peers(open), extra)
    }
}
