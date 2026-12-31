// SPDX-License-Identifier: AGPL-3.0-or-later

use super::{Game, N, Previous, board::block};

fn is_solution(board: &str) -> bool {
    if board.len() != N {
        return false;
    }
    let mut units = [0u16; 27];
    for (cell, digit) in board.bytes().enumerate() {
        if !(b'1'..=b'9').contains(&digit) {
            return false;
        }
        let mask = 1 << (digit - b'1');
        for unit in [cell / 9, 9 + cell % 9, 18 + block(cell)] {
            if units[unit] & mask != 0 {
                return false;
            }
            units[unit] |= mask;
        }
    }
    true
}

impl Previous {
    fn valid(&self) -> bool {
        self.cell < N
            && self.digit <= 9
            && self.points <= 1000
            && if self.digit == 0 {
                self.points == 0
                    && (self.notes | self.strikes) <= 0x1ff
                    && self.accents & !self.notes == 0
                    && self.strikes & self.notes == 0
            } else {
                self.notes | self.accents | self.strikes == 0
            }
    }
}

impl Game {
    /// Check a restored game, including data needed for undo and hint deduplication.
    ///
    /// The caller checks uniqueness when importing the original puzzle.
    pub fn valid(&self) -> bool {
        if !matches!(
            self.mode.as_str(),
            "assisted" | "classic" | "custom" | "arcade" | "eternal"
        ) || self.level > 4
            || self.round == 0
            || self.hearts > 12
            || self.techniques.iter().chain(&self.used).any(|&id| id > 30)
            || self.hints as usize != self.seen.len()
            || self.score != self.total()
        {
            return false;
        }
        let lost = self.mode == "eternal" && self.hearts == 0;
        let status = if lost {
            "lost"
        } else if self.grid == self.solution {
            "won"
        } else {
            "playing"
        };
        if self.status != status
            || self.puzzle == self.solution
            || !is_solution(&self.solution)
            || [
                self.puzzle.len(),
                self.grid.len(),
                self.notes.len(),
                self.accents.len(),
                self.strikes.len(),
                self.points.len(),
            ]
            .iter()
            .any(|&len| len != N)
            || !self.grid.bytes().all(|d| d.is_ascii_digit())
        {
            return false;
        }
        for cell in 0..N {
            let given = self.puzzle.as_bytes()[cell];
            let solved = self.solution.as_bytes()[cell];
            let current = self.grid.as_bytes()[cell];
            if given != b'0' && (given != solved || current != given || self.points[cell] != 0) {
                return false;
            }
            if self.heart_mode() && current != b'0' && current != solved {
                return false;
            }
            if !self.snapshot(cell).valid() {
                return false;
            }
        }
        self.history.iter().all(|changes| {
            !changes.is_empty()
                && changes.len() <= N
                && changes.iter().all(|old| {
                    old.valid()
                        && self.puzzle.as_bytes()[old.cell] == b'0'
                        && (!self.heart_mode()
                            || old.digit == 0
                            || old.digit + b'0' == self.solution.as_bytes()[old.cell])
                })
        }) && self.seen.iter().all(|hint| {
            self.used.contains(&hint.tech)
                && hint.grid.len() == N
                && hint.grid.bytes().all(|d| d.is_ascii_digit())
                && hint.strikes.len() == N
                && hint.strikes.iter().all(|&mask| mask <= 0x1ff)
        })
    }
}
