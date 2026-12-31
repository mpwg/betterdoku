// SPDX-License-Identifier: AGPL-3.0-or-later
//! BetterDoku single-digit chains and simple coloring.

use super::{Board, Cells, HOUSE, PEERS, Step, indices};
use crate::{bit, block, houses};

fn links(positions: Cells, houses: &[Cells]) -> impl Iterator<Item = Cells> {
    houses
        .iter()
        .map(move |h| h & positions)
        .filter(|pair| pair.count_ones() == 2)
}

fn visible(cells: Cells) -> Cells {
    indices(cells).fold(0, |set, i| set | PEERS[i])
}

impl Board<'_> {
    pub(super) fn single_digit(&self, tech: u8) -> Option<Step> {
        for (d, &positions) in self.positions.iter().enumerate() {
            let deduction = match tech {
                23 | 24 => bridged(positions, tech == 24),
                25 => empty_rectangle(positions),
                _ => color(positions, tech == 27),
            };
            if let Some((pattern, targets)) = deduction {
                return self.elimination(tech, pattern, targets, bit(d as u8 + 1));
            }
        }
        None
    }
}

// One endpoint in each conjugate pair must be true. If the two near
// endpoints see one another, at least one far endpoint must be true.
fn bridged(positions: Cells, kite: bool) -> Option<(Cells, Cells)> {
    let rows = &HOUSE[..9];
    let cols = &HOUSE[9..18];
    let orientations = if kite {
        &[(rows, cols)][..]
    } else {
        &[(rows, rows), (cols, cols)][..]
    };
    for &(bases, other) in orientations {
        for a in links(positions, bases) {
            for b in links(positions, other) {
                if a & b != 0 || !kite && a > b {
                    continue;
                }
                for near in indices(a) {
                    let [r, c, bx] = houses(near);
                    let bridge = if kite {
                        HOUSE[bx] & !(HOUSE[r] | HOUSE[c])
                    } else {
                        HOUSE[r] | HOUSE[c]
                    };
                    for mate in indices(b & bridge) {
                        let x = (a ^ (1 << near)).trailing_zeros() as usize;
                        let y = (b ^ (1 << mate)).trailing_zeros() as usize;
                        // Parallel links with both ends aligned form an X-Wing.
                        if !kite && (x / 9 == y / 9 || x % 9 == y % 9) {
                            continue;
                        }
                        let targets = PEERS[x] & PEERS[y] & positions & !(a | b);
                        if targets != 0 {
                            return Some((a | b, targets));
                        }
                    }
                }
            }
        }
    }
    None
}

fn empty_rectangle(positions: Cells) -> Option<(Cells, Cells)> {
    for center in 0..81 {
        let [r, c, b] = houses(center);
        let inside = HOUSE[b] & positions;
        let row = HOUSE[r];
        let col = HOUSE[c];
        if inside & !(row | col) != 0 || inside & !row == 0 || inside & !col == 0 {
            continue;
        }
        // The box candidate must be on the row arm or the column arm.
        // Match an external conjugate link perpendicular to one arm.
        for (arm, other, lines) in [(row, col, &HOUSE[9..18]), (col, row, &HOUSE[..9])] {
            for pair in links(positions, lines) {
                if pair & arm == 0 || pair & HOUSE[b] != 0 {
                    continue;
                }
                let far = (pair & !arm).trailing_zeros() as usize;
                if block(far) == b - 18 {
                    continue;
                }
                // On the near endpoint's branch the box digit is on the other
                // arm. Otherwise the far endpoint is true. Both exclude this target.
                let targets = other & !HOUSE[b] & positions & PEERS[far];
                if targets != 0 {
                    return Some((inside | pair, targets));
                }
            }
        }
    }
    None
}

fn color(positions: Cells, contradiction: bool) -> Option<(Cells, Cells)> {
    let mut edges = [0u128; 81];
    let mut unvisited = 0;
    for pair in links(positions, &HOUSE) {
        for i in indices(pair) {
            edges[i] |= pair ^ (1 << i);
        }
        unvisited |= pair;
    }
    while unvisited != 0 {
        let mut frontier = 1u128 << unvisited.trailing_zeros();
        let mut colors = [0u128; 2];
        let mut side = 0;
        while frontier != 0 {
            colors[side] |= frontier;
            unvisited &= !frontier;
            frontier = indices(frontier).fold(0, |adj, i| adj | edges[i]) & unvisited;
            side ^= 1;
        }
        let [a, b] = colors;
        let sees_a = visible(a);
        let sees_b = visible(b);
        let targets = match (sees_a & a != 0, sees_b & b != 0, contradiction) {
            // One color would duplicate the digit within a house.
            (true, false, true) => a,
            (false, true, true) => b,
            // An uncolored cell sees both possible true colors.
            (false, false, false) => positions & !(a | b) & sees_a & sees_b,
            _ => 0,
        };
        if targets != 0 {
            return Some((a | b, targets));
        }
    }
    None
}
