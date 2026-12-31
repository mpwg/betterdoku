// SPDX-License-Identifier: AGPL-3.0-or-later

//! Deterministic Sudoku rules shared by native and WebAssembly clients.

mod board;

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
            notes: vec![0; N],
            accents: vec![0; N],
            strikes: vec![0; N],
        }
    }

    /// Apply one action and return a stable feedback code, empty on ordinary success.
    pub fn apply(&mut self, action: Action) -> String {
        if self.status != "playing" {
            return "finished".into();
        }
        let mut previous: Vec<_> = (0..N).map(|cell| self.snapshot(cell)).collect();
        let event = match action {
            Action::Set { cells, digit, auto } => self.place(cells, digit, auto),
            Action::Erase { cells } => self.erase(cells),
            Action::Note { cells, digit } => self.mark(cells, digit, Mark::Note),
            Action::Accent { cells, digit } => self.mark(cells, digit, Mark::Accent),
            Action::Strike { cells, digit } => self.mark(cells, digit, Mark::Strike),
            Action::Autonote => self.autonote(),
            Action::Undo => {
                return if self.undo() {
                    String::new()
                } else {
                    "no-history".into()
                };
            }
        };
        previous.retain(|p| self.snapshot(p.cell) != *p);
        if !previous.is_empty() {
            self.history.push(previous);
        }
        if self.grid == self.solution {
            self.status = "won".into();
        }
        event.into()
    }

    fn snapshot(&self, cell: usize) -> Previous {
        Previous {
            cell,
            digit: self.digit(cell),
            notes: self.notes[cell],
            accents: self.accents[cell],
            strikes: self.strikes[cell],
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
