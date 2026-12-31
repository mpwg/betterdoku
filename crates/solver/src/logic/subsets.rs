// SPDX-License-Identifier: AGPL-3.0-or-later
// Modified Rust port of Kermalis/SudokuSolver, copyright (c) 2020 Kermalis.
// Upstream license: Zlib (see LICENSE-Kermalis.md). Changes: AGPL-3.0-or-later.
//! Modified Kermalis naked/hidden tuples, locked candidates and pointing tuples.

use super::{Board, HOUSE, Step, common_peers, indices, subsets, union};
use crate::{bit, block, houses};

impl Board<'_> {
    pub(super) fn tuple(&self, tech: u8, size: u32, hidden: bool) -> Option<Step> {
        let split = matches!(tech, 5 | 7 | 10 | 12);
        // Keep the source's box, row, column traversal for each index.
        for house in (0..9).flat_map(|i| [HOUSE[i + 18], HOUSE[i], HOUSE[i + 9]]) {
            let eligible = if hidden {
                self.positions
                    .iter()
                    .enumerate()
                    .fold(0, |set, (digit, pos)| {
                        if (2..=size).contains(&(pos & house).count_ones()) {
                            set | 1 << digit
                        } else {
                            set
                        }
                    })
            } else {
                indices(house).fold(0, |set, i| {
                    if (2..=size).contains(&self.masks[i].count_ones()) {
                        set | 1 << i
                    } else {
                        set
                    }
                })
            };
            for choice in subsets(eligible, size) {
                // In a hidden tuple, N digits are confined to N cells.
                // In a naked tuple, N cells contain only N possible digits.
                let (pattern, mask) = if hidden {
                    let cells = indices(choice).fold(0, |set, d| set | self.positions[d]) & house;
                    if cells.count_ones() != size {
                        continue;
                    }
                    (cells, choice as u16)
                } else {
                    let mask = union(choice, self.masks);
                    if mask.count_ones() != size {
                        continue;
                    }
                    (choice, mask)
                };
                let first = pattern.trailing_zeros() as usize;
                if size < 4 && split != (pattern & !HOUSE[18 + block(first)] != 0) {
                    continue;
                }
                let (targets, remove) = if hidden {
                    (pattern, !mask)
                } else {
                    (common_peers(pattern), mask)
                };
                if let Some(step) = self.elimination(tech, pattern, targets, remove) {
                    return Some(step);
                }
            }
        }
        None
    }

    pub(super) fn intersection(&self, tech: u8) -> Option<Step> {
        let sources = if tech == 3 {
            &HOUSE[..18]
        } else {
            &HOUSE[18..]
        };
        for &source in sources {
            // The source examines row intersections before column ones.
            let directions = if tech == 4 { 0..2 } else { 2..3 };
            for direction in directions {
                for (d, &positions) in self.positions.iter().enumerate() {
                    let pattern = positions & source;
                    if !(2..=3).contains(&pattern.count_ones()) {
                        continue;
                    }
                    let first = pattern.trailing_zeros() as usize;
                    // All positions in the source house lie in one other house.
                    let target = HOUSE[houses(first)[direction]];
                    if target == source || pattern & !target != 0 {
                        continue;
                    }
                    let outside = target & !source & positions;
                    if outside != 0 {
                        return self.elimination(tech, pattern, outside, bit(d as u8 + 1));
                    }
                }
            }
        }
        None
    }
}
