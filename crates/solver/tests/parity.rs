// SPDX-License-Identifier: AGPL-3.0-or-later
// Reference cases from Kermalis/SudokuSolver, copyright (c) 2020 Kermalis.
// Upstream license: Zlib (see LICENSE-Kermalis.md). Changes: AGPL-3.0-or-later.
//! First named action in each executed Kermalis TestSolverTechniques case.
mod common;
use common::{grid, masks, records};
use solver::{Step, find_step_with_givens};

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
    let fields = records().find(|fields| fields[0] == name).unwrap();
    let givens = grid(fields[1]);
    let current = grid(fields[3]);
    let masks = masks(fields[4]);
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

#[test]
fn logical_solver_completes_the_eight_public_puzzles_without_search_placements() {
    use solver::{candidates, next_step_with_givens};
    for fields in records() {
        let givens = grid(fields[1]);
        let solved = grid(fields[2]);
        let mut current = givens;
        let mut masks = candidates(&current);
        for _ in 0..=729 {
            if current == solved {
                break;
            }
            let step = next_step_with_givens(&givens, &current, &masks, 4)
                .or_else(|| find_step_with_givens(&givens, &current, &masks, 31))
                .unwrap_or_else(|| panic!("stalled in {} on {current:?}", fields[0]));
            if let Some((i, d)) = step.place {
                assert_eq!(solved[i], d);
                current[i] = d;
                for (m, legal) in masks.iter_mut().zip(candidates(&current)) {
                    *m &= legal;
                }
            }
            for (i, d) in step.remove {
                assert_ne!(solved[i], d);
                assert_ne!(masks[i] & (1 << (d - 1)), 0);
                masks[i] &= !(1 << (d - 1));
            }
        }
        assert_eq!(current, solved, "{}", fields[0]);
    }
}

#[test]
fn matches_all_eight_kermalis_solutions() {
    use solver::{count_solutions, solve};
    let mut cases = 0;
    for fields in records() {
        let puzzle = grid(fields[1]);
        assert_eq!(count_solutions(&puzzle), 1, "{}", fields[0]);
        assert_eq!(solve(&puzzle), Some(grid(fields[2])), "{}", fields[0]);
        cases += 1;
    }
    assert_eq!(cases, 8);
}
