// SPDX-License-Identifier: AGPL-3.0-or-later

//! Deterministic Sudoku rules shared by native and WebAssembly clients.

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
}

/// Previous values of one changed cell.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Previous {
    cell: usize,
    digit: u8,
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
    pub history: Vec<Vec<Previous>>,
}

fn block(cell: usize) -> usize {
    cell / 27 * 3 + cell % 9 / 3
}

fn peers(a: usize, b: usize) -> bool {
    a != b && (a / 9 == b / 9 || a % 9 == b % 9 || block(a) == block(b))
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
        }
    }

    /// Apply one action and return a stable feedback code, empty on ordinary success.
    pub fn apply(&mut self, action: Action) -> String {
        if self.status != "playing" {
            return "finished".into();
        }
        let mut previous: Vec<_> = (0..N).map(|cell| self.snapshot(cell)).collect();
        let event = match action {
            Action::Set { cells, digit, .. } => {
                let [cell] = cells[..] else {
                    return "invalid".into();
                };
                if cell >= N || !(1..=9).contains(&digit) {
                    return "invalid".into();
                }
                if self.puzzle.as_bytes()[cell] != b'0' {
                    return "given".into();
                }
                self.write_digit(cell, digit);
                if (0..N).any(|p| peers(cell, p) && self.digit(p) == digit) {
                    "conflict"
                } else {
                    ""
                }
            }
            Action::Erase { cells } => {
                if cells.is_empty() || cells.iter().any(|&cell| cell >= N) {
                    return "invalid".into();
                }
                if cells
                    .iter()
                    .all(|&cell| self.puzzle.as_bytes()[cell] != b'0')
                {
                    return "given".into();
                }
                for cell in cells {
                    if self.puzzle.as_bytes()[cell] == b'0' {
                        self.write_digit(cell, 0);
                    }
                }
                ""
            }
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
        }
    }

    fn undo(&mut self) -> bool {
        let Some(changes) = self.history.pop() else {
            return false;
        };
        for p in changes {
            self.write_digit(p.cell, p.digit);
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
