// SPDX-License-Identifier: AGPL-3.0-or-later
// Reference cases from Kermalis/SudokuSolver, copyright (c) 2020 Kermalis.
// Upstream license: Zlib (see LICENSE-Kermalis.md). Changes: AGPL-3.0-or-later.
use solver::{Grid, Masks};

pub fn grid(s: &str) -> Grid {
    s.as_bytes()
        .try_into()
        .map(|b: &[u8; 81]| b.map(|d| d - b'0'))
        .unwrap()
}

pub fn masks(s: &str) -> Masks {
    assert_eq!(s.len(), 243);
    std::array::from_fn(|i| u16::from_str_radix(&s[3 * i..3 * i + 3], 16).unwrap())
}

pub fn records() -> impl Iterator<Item = [&'static str; 8]> {
    include_str!("../reference.txt")
        .lines()
        .filter(|s| !s.starts_with('#'))
        .map(|line| line.split('|').collect::<Vec<_>>().try_into().unwrap())
}
