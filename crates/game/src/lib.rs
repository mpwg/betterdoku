// SPDX-License-Identifier: AGPL-3.0-or-later

//! Deterministic Sudoku rules shared by native and WebAssembly clients.
//!
//! The provisional puzzle multiplier is 1 + 0.25 per level above beginner
//! plus 0.05 per distinct technique other than naked and hidden singles.
//! We round the multiplier to one decimal
//! before applying it, choosing the even neighbor on ties.

mod board;
mod score;
mod validate;

use board::Mark;
use serde::{Deserialize, Serialize};

const N: usize = 81;

/// A single user gesture. Cells use row-major indices from 0 to 80.
#[derive(Debug, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "lowercase")]
pub enum Action {
    Set {
        cells: Vec<usize>,
        digit: u8,
        #[serde(default)]
        auto: bool,
    },
    Erase {
        cells: Vec<usize>,
    },
    Undo,
    Tick {
        seconds: u32,
    },
    Hint {
        tech: u8,
    },
    Recover,
    Next {
        puzzle: String,
        solution: String,
        level: u8,
        techniques: Vec<u8>,
    },
    Autonote,
    Note {
        cells: Vec<usize>,
        digit: u8,
    },
    Accent {
        cells: Vec<usize>,
        digit: u8,
    },
    Strike {
        cells: Vec<usize>,
        digit: u8,
    },
}

/// Previous values of one changed cell.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Previous {
    cell: usize,
    digit: u8,
    notes: u16,
    accents: u16,
    strikes: u16,
    points: u16,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
struct SeenHint {
    grid: String,
    strikes: Vec<u16>,
    tech: u8,
}

/// One round, including all reversible edits and elapsed playing time.
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Game {
    pub puzzle: String,
    pub solution: String,
    pub mode: String,
    pub level: u8,
    pub daily: bool,
    pub techniques: Vec<u8>,
    pub grid: String,
    pub status: String,
    pub points: Vec<u16>,
    pub seconds: u32,
    pub hearts: u8,
    pub hints: u32,
    seen: Vec<SeenHint>,
    pub used: Vec<u8>,
    pub recovered: u32,
    pub score: i32,
    pub run_score: i32,
    pub round: u32,
    pub notes: Vec<u16>,
    pub accents: Vec<u16>,
    pub strikes: Vec<u16>,
    pub history: Vec<Vec<Previous>>,
}

impl Game {
    /// Start a puzzle with its unique solution supplied by the solver.
    pub fn new(
        puzzle: String,
        solution: String,
        mode: String,
        level: u8,
        daily: bool,
        techniques: Vec<u8>,
    ) -> Self {
        Self {
            grid: puzzle.clone(),
            puzzle,
            solution,
            mode,
            level,
            daily,
            techniques,
            status: "playing".into(),
            history: vec![],
            points: vec![0; N],
            seconds: 0,
            hearts: 12,
            hints: 0,
            seen: vec![],
            used: vec![],
            recovered: 0,
            score: 0,
            run_score: 0,
            round: 1,
            notes: vec![0; N],
            accents: vec![0; N],
            strikes: vec![0; N],
        }
    }

    /// Apply one action and return a stable feedback code, empty on ordinary success.
    pub fn apply(&mut self, action: Action) -> String {
        if !self.valid() {
            return "invalid".into();
        }
        if let Action::Next {
            puzzle,
            solution,
            level,
            techniques,
        } = action
        {
            if self.mode != "eternal" || self.status != "won" {
                return "next-disabled".into();
            }
            let mut next = Self::new(
                puzzle,
                solution,
                self.mode.clone(),
                level,
                false,
                techniques,
            );
            next.hearts = self.hearts;
            next.run_score = self.run_score.saturating_add(self.score);
            next.round = self.round.saturating_add(1);
            if !next.valid() {
                return "invalid".into();
            }
            *self = next;
            return String::new();
        }
        if self.status != "playing" {
            return "finished".into();
        }
        let event = match action {
            Action::Tick { seconds } => {
                self.seconds = self.seconds.saturating_add(seconds);
                return String::new();
            }
            Action::Hint { tech } => self.hint(tech),
            Action::Recover => self.recover(),
            Action::Undo => {
                if self.undo() {
                    ""
                } else {
                    "no-history"
                }
            }
            Action::Set { cells, digit, auto } => self.edit(|game| game.place(cells, digit, auto)),
            Action::Erase { cells } => self.edit(|game| game.erase(cells)),
            Action::Note { cells, digit } => self.edit(|game| game.mark(cells, digit, Mark::Note)),
            Action::Accent { cells, digit } => {
                self.edit(|game| game.mark(cells, digit, Mark::Accent))
            }
            Action::Strike { cells, digit } => {
                self.edit(|game| game.mark(cells, digit, Mark::Strike))
            }
            Action::Autonote => self.edit(Self::autonote),
            Action::Next { .. } => unreachable!(),
        };
        if self.grid == self.solution {
            self.status = "won".into();
            if self.mode == "eternal" {
                self.hearts = (self.hearts + 1).min(12);
            }
        }
        self.score = self.total();
        event.into()
    }

    fn edit(&mut self, action: impl FnOnce(&mut Self) -> &'static str) -> &'static str {
        let mut previous: Vec<_> = (0..N).map(|cell| self.snapshot(cell)).collect();
        let event = action(self);
        previous.retain(|p| self.snapshot(p.cell) != *p);
        if !previous.is_empty() {
            self.history.push(previous);
        }
        event
    }

    fn heart_mode(&self) -> bool {
        matches!(self.mode.as_str(), "arcade" | "eternal")
    }

    fn charge(&mut self, quarters: u8) {
        self.hearts = self.hearts.saturating_sub(quarters);
        if self.mode == "eternal" && self.hearts == 0 {
            self.status = "lost".into();
        }
    }

    fn hint(&mut self, tech: u8) -> &'static str {
        if tech > 30 {
            return "invalid";
        }
        if let Some((_, reason)) = self.conflict() {
            return reason;
        }
        // The solver chooses a deterministic step for a fixed position.
        // Language, display stage and ordinary notes do not change that step.
        if self
            .seen
            .iter()
            .any(|hint| hint.tech == tech && hint.grid == self.grid && hint.strikes == self.strikes)
        {
            return "";
        }
        self.seen.push(SeenHint {
            grid: self.grid.clone(),
            strikes: self.strikes.clone(),
            tech,
        });
        if !self.used.contains(&tech) {
            self.used.push(tech);
        }
        self.hints = self.hints.saturating_add(1);
        if self.heart_mode() {
            self.charge(1);
        }
        ""
    }

    fn recover(&mut self) -> &'static str {
        if self.mode == "eternal" {
            return "recovery-disabled";
        }
        if self.conflict().is_none() {
            return "no-conflict";
        }
        // Keep a failed search atomic even when history is incomplete.
        let mut prior = self.clone();
        while prior.undo() {
            if prior.conflict().is_none() {
                prior.recovered = prior.recovered.saturating_add(1);
                *self = prior;
                return "";
            }
        }
        "no-history"
    }

    /// Return technique IDs to credit once when this round is recorded.
    pub fn earned(&self) -> Vec<u8> {
        let mut result = Vec::new();
        if self.status == "won" && self.recovered == 0 {
            for &tech in &self.techniques {
                if !self.used.contains(&tech) && !result.contains(&tech) {
                    result.push(tech);
                }
            }
        }
        result
    }

    fn snapshot(&self, cell: usize) -> Previous {
        Previous {
            cell,
            digit: self.digit(cell),
            notes: self.notes[cell],
            accents: self.accents[cell],
            strikes: self.strikes[cell],
            points: self.points[cell],
        }
    }

    fn undo(&mut self) -> bool {
        let Some(changes) = self.history.pop() else {
            return false;
        };
        for p in changes {
            self.write_digit(p.cell, p.digit);
            self.notes[p.cell] = p.notes;
            self.accents[p.cell] = p.accents;
            self.strikes[p.cell] = p.strikes;
            self.points[p.cell] = p.points;
        }
        true
    }

    fn digit(&self, cell: usize) -> u8 {
        self.grid.as_bytes()[cell] - b'0'
    }

    fn write_digit(&mut self, cell: usize, digit: u8) {
        self.grid.replace_range(cell..=cell, &digit.to_string());
    }
}
