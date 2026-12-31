// SPDX-License-Identifier: AGPL-3.0-or-later

use super::{Game, N};

pub(super) enum Mark {
    Note,
    Accent,
    Strike,
}

pub(super) fn block(cell: usize) -> usize {
    cell / 27 * 3 + cell % 9 / 3
}

fn peers(a: usize, b: usize) -> bool {
    a != b && (a / 9 == b / 9 || a % 9 == b % 9 || block(a) == block(b))
}

fn bit(digit: u8) -> u16 {
    1 << (digit - 1)
}

impl Game {
    /// Return the first incorrect digit or exclusion before requesting a hint.
    ///
    /// The caller established uniqueness when loading the puzzle. A partial
    /// position is solvable exactly when its constraints preserve that solution.
    pub fn conflict(&self) -> Option<(usize, &'static str)> {
        for cell in 0..N {
            let correct = self.answer(cell);
            if self.digit(cell) != 0 && self.digit(cell) != correct {
                return Some((cell, "wrong-entry"));
            }
            if self.strikes[cell] & bit(correct) != 0 {
                return Some((cell, "wrong-strike"));
            }
        }
        None
    }

    fn answer(&self, cell: usize) -> u8 {
        self.solution.as_bytes()[cell] - b'0'
    }

    fn given(&self, cell: usize) -> bool {
        self.puzzle.as_bytes()[cell] != b'0'
    }

    fn candidates(&self, cell: usize) -> u16 {
        let mut available = 0x1ff;
        for peer in 0..N {
            if peers(cell, peer) && self.digit(peer) != 0 {
                available &= !bit(self.digit(peer));
            }
        }
        available
    }

    pub(super) fn place(&mut self, cells: Vec<usize>, digit: u8, auto: bool) -> &'static str {
        let [cell] = cells[..] else { return "invalid" };
        if cell >= N || !(1..=9).contains(&digit) {
            return "invalid";
        }
        if self.given(cell) {
            return "given";
        }
        if self.digit(cell) == digit {
            return "";
        }
        if self.heart_mode() && digit != self.answer(cell) {
            self.charge(4);
            return "mistake";
        }
        self.enter(cell, digit);
        if self.candidates(cell) & bit(digit) == 0 {
            return "conflict";
        }
        if auto && !(self.mode == "classic" && self.daily) && self.conflict().is_none() {
            self.complete_block(block(cell));
        }
        ""
    }

    fn enter(&mut self, cell: usize, digit: u8) {
        self.write_digit(cell, digit);
        self.notes[cell] = 0;
        self.accents[cell] = 0;
        self.strikes[cell] = 0;
        self.points[cell] = self.entry_value();
        for peer in 0..N {
            if peers(cell, peer) {
                self.notes[peer] &= !bit(digit);
                self.accents[peer] &= !bit(digit);
                self.strikes[peer] &= !bit(digit);
            }
        }
    }

    fn complete_block(&mut self, target: usize) {
        // Only fill a singleton if the player's marks account for all legal
        // candidates. Never silently insert a missing note or guess a digit.
        while let Some(cell) = (0..N).find(|&cell| {
            block(cell) == target
                && self.digit(cell) == 0
                && self.notes[cell].is_power_of_two()
                && self.notes[cell] == (self.candidates(cell) & !self.strikes[cell])
        }) {
            self.enter(cell, self.notes[cell].trailing_zeros() as u8 + 1);
        }
    }

    pub(super) fn mark(&mut self, mut cells: Vec<usize>, digit: u8, kind: Mark) -> &'static str {
        if cells.is_empty() || cells.iter().any(|&cell| cell >= N) || !(1..=9).contains(&digit) {
            return "invalid";
        }
        cells.retain(|&cell| !self.given(cell));
        if cells.is_empty() {
            return "given";
        }
        cells.retain(|&cell| self.digit(cell) == 0);
        if cells.is_empty() {
            return "filled";
        }
        let mask = bit(digit);
        // A drag through a mixed selection makes it uniform. Revisiting a
        // cell in a single gesture must not toggle it twice.
        let active = match kind {
            Mark::Note => &self.notes,
            Mark::Accent => &self.accents,
            Mark::Strike => &self.strikes,
        };
        let remove = cells.iter().all(|&cell| active[cell] & mask != 0);
        let mut event = "";
        for cell in cells {
            self.notes[cell] &= !mask;
            self.accents[cell] &= !mask;
            self.strikes[cell] &= !mask;
            match (&kind, remove) {
                (Mark::Strike, false) => {
                    self.strikes[cell] |= mask;
                    if digit == self.answer(cell) {
                        event = "strike-conflict";
                    }
                }
                (Mark::Note, true) => {}
                (Mark::Accent, false) => {
                    self.notes[cell] |= mask;
                    self.accents[cell] |= mask;
                }
                _ => self.notes[cell] |= mask,
            }
        }
        event
    }

    pub(super) fn autonote(&mut self) -> &'static str {
        for cell in 0..N {
            if self.digit(cell) == 0 {
                self.notes[cell] = self.candidates(cell) & !self.strikes[cell];
                self.accents[cell] &= self.notes[cell];
            }
        }
        ""
    }

    fn clear(&mut self, cell: usize) {
        self.write_digit(cell, 0);
        self.points[cell] = 0;
        self.notes[cell] = 0;
        self.accents[cell] = 0;
        self.strikes[cell] = 0;
    }

    pub(super) fn erase(&mut self, cells: Vec<usize>) -> &'static str {
        if cells.is_empty() || cells.iter().any(|&cell| cell >= N) {
            return "invalid";
        }
        if cells.iter().all(|&cell| self.given(cell)) {
            return "given";
        }
        for cell in cells {
            if !self.given(cell) {
                self.clear(cell);
            }
        }
        ""
    }
}
