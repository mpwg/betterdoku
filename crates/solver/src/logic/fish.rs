// SPDX-License-Identifier: AGPL-3.0-or-later
// Modified Rust port of Kermalis/SudokuSolver, copyright (c) 2020 Kermalis.
// Upstream license: Zlib (see LICENSE-Kermalis.md). Changes: AGPL-3.0-or-later.
//! Modified Kermalis basic fish with BetterDoku finned variants.

use super::{Board, Cells, HOUSE, Step, indices, subsets};
use crate::{bit, block};

fn lines(ids: Cells) -> Cells {
    indices(ids).fold(0, |set, h| set | HOUSE[h])
}

impl Board<'_> {
    pub(super) fn fish(&self, tech: u8, size: u32) -> Option<Step> {
        let finned = tech >= 28;
        for (d, &positions) in self.positions.iter().enumerate() {
            for (base, cover) in [(0, 9), (9, 0)] {
                let max = if finned { size + 2 } else { size };
                let eligible = (base..base + 9)
                    .filter(|&h| (2..=max).contains(&(positions & HOUSE[h]).count_ones()))
                    .fold(0, |set, h| set | 1 << h);
                for chosen in subsets(eligible, size) {
                    let pattern = positions & lines(chosen);
                    let mut covers = 0u128;
                    let mut singles = 0u128;
                    for (h, &line) in HOUSE.iter().enumerate().skip(cover).take(9) {
                        match (pattern & line).count_ones() {
                            0 => {}
                            1 => singles |= 1 << h,
                            _ => covers |= 1 << h,
                        }
                    }
                    // A proper fish uses every cover at least twice. For a
                    // finned fish only one base line has extra candidates.
                    if covers.count_ones() != size || finned != (singles != 0) {
                        continue;
                    }
                    let mut targets = positions & lines(covers) & !pattern;
                    if finned {
                        let fins = pattern & lines(singles);
                        let first = fins.trailing_zeros() as usize;
                        let box_cells = HOUSE[18 + block(first)];
                        let fin_line = if base == 0 { first / 9 } else { 9 + first % 9 };
                        if fins & !(box_cells & HOUSE[fin_line]) != 0
                            || (pattern & HOUSE[fin_line] & !fins).count_ones() < 2
                        {
                            continue;
                        }
                        // No fin true => ordinary fish. Any fin true =>
                        // the candidate is excluded from the rest of its box.
                        targets &= box_cells;
                    }
                    if targets != 0 {
                        return self.elimination(tech, pattern, targets, bit(d as u8 + 1));
                    }
                }
            }
        }
        None
    }
}
