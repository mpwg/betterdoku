// SPDX-License-Identifier: AGPL-3.0-or-later
//! First named action in each executed Kermalis TestSolverTechniques case.
use solver::{Grid, Masks, Step, find_step_with_givens};

fn grid(s: &str) -> Grid {
    s.as_bytes()
        .try_into()
        .map(|b: &[u8; 81]| b.map(|d| d - b'0'))
        .unwrap()
}

fn actions(field: &str) -> Vec<(usize, u8)> {
    field
        .split(',')
        .filter(|s| !s.is_empty())
        .map(|pair| {
            let (cell, digit) = pair.split_once('.').unwrap();
            (cell.parse().unwrap(), digit.parse().unwrap())
        })
        .collect()
}

fn compare(name: &str, tech: u8) {
    let line = include_str!("reference.txt")
        .lines()
        .find(|line| line.starts_with(name))
        .unwrap();
    let fields: Vec<_> = line.split('|').collect();
    let givens = grid(fields[1]);
    let current = grid(fields[3]);
    let masks: Masks =
        std::array::from_fn(|i| u16::from_str_radix(&fields[4][3 * i..3 * i + 3], 16).unwrap());
    let mut cells: Vec<usize> = fields[5].split(',').map(|s| s.parse().unwrap()).collect();
    let place = actions(fields[6]).first().copied();
    let remove = if place.is_none() {
        actions(fields[7])
    } else {
        vec![]
    };
    if tech == 4 {
        // The source highlights a complete box segment, including non-candidates.
        cells.retain(|&i| masks[i] & (1 << (remove[0].1 - 1)) != 0);
    }
    let expected = Step {
        tech,
        cells,
        place,
        remove,
    };
    let mut actual = find_step_with_givens(&givens, &current, &masks, tech).expect(name);
    actual.cells.sort_unstable();
    actual.remove.sort_unstable();
    assert_eq!(actual, expected, "{name}");
}

#[test]
fn hidden_rectangle() {
    compare("Hidden rectangle", 19);
}
#[test]
fn hidden_quadruple() {
    compare("Hidden quadruple", 17);
}
#[test]
fn hidden_triple() {
    compare("Hidden triple", 12);
}
#[test]
fn jellyfish() {
    compare("Jellyfish", 22);
}
#[test]
fn naked_triple() {
    compare("Naked triple", 10);
}
#[test]
fn pointing_tuple() {
    compare("Pointing tuple", 4);
}
#[test]
fn xy_chain() {
    compare("XY-Chain", 31);
}
#[test]
fn y_wing() {
    compare("Y-Wing", 14);
}
