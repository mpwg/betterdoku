// SPDX-License-Identifier: AGPL-3.0-or-later
// Modified Rust port of Kermalis/SudokuSolver, copyright (c) 2020 Kermalis.
// Upstream license: Zlib (see LICENSE-Kermalis.md). Changes: AGPL-3.0-or-later.
//! Modified Kermalis Y-Wing and XYZ-Wing.

use super::{Board, PEERS, Step, indices};

impl Board<'_> {
    pub(super) fn wing(&self, tech: u8) -> Option<Step> {
        let xyz = tech == 16;
        let bivalue = self
            .masks
            .iter()
            .enumerate()
            .filter(|(_, m)| m.count_ones() == 2)
            .fold(0, |set, (i, _)| set | 1 << i);
        for (pivot, &center) in self.masks.iter().enumerate() {
            if center.count_ones() != if xyz { 3 } else { 2 } {
                continue;
            }
            let mut wings = PEERS[pivot] & bivalue;
            while wings != 0 {
                let a = wings.trailing_zeros() as usize;
                wings &= wings - 1;
                for b in indices(wings & !PEERS[a]) {
                    let left = self.masks[a];
                    let right = self.masks[b];
                    let z = left & right;
                    if z.count_ones() != 1
                        || center != if xyz { left | right } else { left ^ right }
                    {
                        continue;
                    }
                    // XYZ also requires the target to see the pivot.
                    let mut targets = PEERS[a] & PEERS[b];
                    if xyz {
                        targets &= PEERS[pivot];
                    }
                    let pattern = 1 << pivot | 1 << a | 1 << b;
                    if let Some(step) = self.elimination(tech, pattern, targets, z) {
                        return Some(step);
                    }
                }
            }
        }
        None
    }
}

// The reference interleaves column-major box, row and column neighbours.
fn neighbors(i: usize) -> impl Iterator<Item = usize> {
    let corner = i / 27 * 27 + i % 9 / 3 * 3;
    (0..9).flat_map(move |n| {
        [corner + n / 3 + n % 3 * 9, i / 9 * 9 + n, n * 9 + i % 9]
            .into_iter()
            .enumerate()
            .filter_map(move |(kind, j)| {
                (i != j && (kind == 0 || crate::block(j) != crate::block(i))).then_some(j)
            })
    })
}

impl Board<'_> {
    pub(super) fn xy_chain(&self) -> Option<Step> {
        for start in (0..81).map(|i| i % 9 * 9 + i / 9) {
            if self.masks[start].count_ones() != 2 {
                continue;
            }
            for end in crate::digits(self.masks[start]) {
                let mut seen = [0; 81];
                let end = crate::bit(end);
                if let Some(step) = self.extend(
                    &mut seen,
                    1 << start,
                    PEERS[start],
                    start,
                    end,
                    self.masks[start] ^ end,
                ) {
                    return Some(step);
                }
            }
        }
        None
    }

    fn extend(
        &self,
        seen: &mut [u16; 81],
        path: u128,
        targets: u128,
        current: usize,
        end: u16,
        link: u16,
    ) -> Option<Step> {
        // Each (cell, outgoing candidate) needs at most one expansion.
        if seen[current] & link != 0 {
            return None;
        }
        seen[current] |= link;
        for i in neighbors(current) {
            let m = self.masks[i];
            if path & (1 << i) != 0 || m.count_ones() != 2 || m & link == 0 {
                continue;
            }
            let next = path | 1 << i;
            let other = m ^ link;
            if other == end
                && path.count_ones() > 1
                && let Some(step) = self.elimination(31, next, targets & PEERS[i], end)
            {
                return Some(step);
            }
            if let Some(step) = self.extend(seen, next, targets, i, end, other) {
                return Some(step);
            }
        }
        None
    }
}
